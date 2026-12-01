import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { convertToCode } from "./common/retrieveUI/convertToCode";
import { generateHTMLPreview, htmlMain } from "./html/htmlMain";
import { exportNodeAsPNG, restoreExportVisibility } from "./common/images";

const settings = { ...defaultPluginSettings, useColorVariables: false };
const box = { x: 10, y: 20, width: 120, height: 40 };
const solid = { type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 1 };
const style = {
  fontName: { family: "Inter", style: "Regular" },
  fontSize: 16,
  fontWeight: 400,
  letterSpacing: { unit: "PIXELS", value: 0 },
  lineHeight: { unit: "AUTO" },
  textCase: "ORIGINAL",
  textDecoration: "NONE",
  fills: [solid],
  openTypeFeatures: {},
  textAutoResize: "NONE",
  textAlignHorizontal: "LEFT",
  textAlignVertical: "TOP",
};

// Fixtures implement the Figma calls the reader uses. Generators see only the
// result of the real normalization step, including parent links and segments.
function liveLayer<
  T extends {
    id: string;
    name: string;
    type: string;
    absoluteBoundingBox: typeof box;
  },
>(doc: T) {
  return {
    ...doc,
    absoluteTransform: [
      [1, 0, doc.absoluteBoundingBox.x],
      [0, 1, doc.absoluteBoundingBox.y],
    ],
    width: doc.absoluteBoundingBox.width,
    height: doc.absoluteBoundingBox.height,
    exportAsync: async () => ({ document: structuredClone(doc) }),
  };
}
const asSelection = (layer: object) => [layer as SceneNode];
function caption(characters: string, name = "Caption") {
  return {
    ...liveLayer({
      id: "1:2",
      name,
      type: "TEXT",
      characters,
      style,
      absoluteBoundingBox: box,
      fills: [solid],
    }),
    getStyledTextSegments: () => [
      { ...style, start: 0, end: characters.length, characters },
    ],
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("selection to generated code", () => {
  it("preserves punctuation, interpolation markers and markup as literal design text", async () => {
    vi.stubGlobal("figma", { mixed: Symbol() });
    const text = 'Don\'t press "Save" <b>yet</b> $price \\path\nNext';
    const nodes = await nodesToJSON(asSelection(caption(text)), settings);
    const html = await convertToCode(nodes, settings);
    expect(html).toContain("&lt;b&gt;yet&lt;/b&gt;");
    expect(html).toContain("<br/>Next");
    expect((await generateHTMLPreview(nodes, settings)).content).toContain(
      "&lt;b&gt;",
    );
    for (const tailwindGenerationMode of ["html", "jsx"] as const) {
      const code = await convertToCode(nodes, {
        ...settings,
        framework: "Tailwind",
        tailwindGenerationMode,
      });
      expect(code).toContain("&lt;b&gt;");
    }
    const flutter = await convertToCode(nodes, {
      ...settings,
      framework: "Flutter",
    });
    expect(flutter).toContain(JSON.stringify(text).replace(/\$/g, "\\$"));
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(swift).toContain("Text(" + JSON.stringify(text) + ")");
  });

  it.each([true, false])(
    "prefixes Tailwind utilities across single- and multi-segment JSX with v4=%s",
    async (useTailwind4) => {
      vi.stubGlobal("figma", { mixed: Symbol() });
      const text = caption("Hello world", "Caption");
      const nodes = await nodesToJSON(
        asSelection({
          ...text,
          getStyledTextSegments: () => [
            { ...style, start: 0, end: 5, characters: "Hello" },
            {
              ...style,
              fontWeight: 700,
              start: 5,
              end: 11,
              characters: " world",
            },
          ],
        }),
        settings,
      );
      const code = await convertToCode(nodes, {
        ...settings,
        framework: "Tailwind",
        tailwindGenerationMode: "jsx",
        showLayerNames: true,
        useTailwind4,
        customTailwindPrefix: "tw-",
      });
      const prefix = useTailwind4 ? "tw:" : "tw-";
      expect(code).toContain('className="Caption ' + prefix);
      expect(code).toContain('<span className="' + prefix);
      expect(code).toContain(prefix + "font-bold");
      expect(code).not.toContain(' class="');
    },
  );

  it("keeps native dimensions for diagonal children and selected roots", async () => {
    const side = 120 / Math.SQRT2;
    const doc = {
      id: "1:3",
      type: "RECTANGLE",
      name: "Diagonal",
      rotation: Math.PI / 4,
      absoluteBoundingBox: { x: 30, y: 40, width: side, height: side },
    };
    const c = Math.SQRT1_2;
    const child = {
      ...liveLayer(doc),
      width: 100,
      height: 20,
      absoluteTransform: [
        [c, -c, 30 + 20 * c],
        [c, c, 40],
      ],
    };
    const frame = {
      ...liveLayer({
        id: "1:1",
        name: "Frame",
        type: "FRAME",
        absoluteBoundingBox: box,
        children: [doc],
      }),
      children: [child],
    };
    const [root] = await nodesToJSON(asSelection(frame), settings);
    expect(root).toMatchObject({ children: [{ width: 100, height: 20 }] });
    expect(await nodesToJSON(asSelection(child), settings)).toMatchObject([
      { width: 100, height: 20 },
    ]);
  });

  it("keeps overlapping group children together and composites their opacity", async () => {
    vi.stubGlobal("figma", { mixed: Symbol() });
    const front = {
      id: "3:3",
      name: "Front",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      fills: [solid],
    };
    const back = { ...front, id: "3:4", name: "Back" };
    const group = {
      id: "3:2",
      name: "Badge",
      type: "GROUP",
      opacity: 0.5,
      absoluteBoundingBox: box,
      children: [front, back],
    };
    const frame = {
      id: "3:1",
      name: "Row",
      type: "FRAME",
      layoutMode: "HORIZONTAL",
      absoluteBoundingBox: box,
      children: [group],
    };
    // The canvas axes are rotated by 90 degrees. A 4px, 7px offset from
    // the group origin appears on canvas as (-7, 4).
    const canvasPose = (x: number, y: number) => [
      [0, -1, x],
      [1, 0, y],
    ];
    const nodes = await nodesToJSON(
      asSelection({
        ...liveLayer(frame),
        absoluteTransform: canvasPose(0, 0),
        children: [
          {
            ...liveLayer(group),
            absoluteTransform: canvasPose(-20, 10),
            children: [front, back].map((doc) => ({
              ...liveLayer(doc),
              absoluteTransform: canvasPose(-27, 14),
            })),
          },
        ],
      }),
      settings,
    );
    expect(nodes).toMatchObject([
      {
        children: [
          {
            type: "GROUP",
            opacity: 0.5,
            x: 10,
            y: 20,
            children: [
              { x: 4, y: 7 },
              { x: 4, y: 7 },
            ],
          },
        ],
      },
    ]);
    const html = await convertToCode(nodes, settings);
    expect(html).toContain("opacity: 0.50");
    expect(html.match(/left: 4px; top: 7px; position: absolute/g)).toHaveLength(
      2,
    );
    const tailwind = await convertToCode(nodes, {
      ...settings,
      framework: "Tailwind",
    });
    expect(tailwind).toContain("opacity-50");
    expect(tailwind.match(/left-\[4px\] top-\[7px\] absolute/g)).toHaveLength(
      2,
    );
    for (const [framework, opacity] of [
      ["Flutter", "opacity: 0.50"],
      ["SwiftUI", ".opacity(0.50)"],
      ["Compose", "alpha(0.50f)"],
    ] as const) {
      expect(await convertToCode(nodes, { ...settings, framework })).toContain(
        opacity,
      );
    }
  });

  it("keeps styles, names and preview dimensions local to each HTML conversion", async () => {
    vi.stubGlobal("figma", { mixed: Symbol() });
    const a = await nodesToJSON(
      asSelection(caption("Alpha", "First")),
      settings,
    );
    const b = await nodesToJSON(
      asSelection(caption("Beta", "Second")),
      settings,
    );
    const svelte = { ...settings, htmlGenerationMode: "svelte" as const };
    const [one, two] = await Promise.all([
      htmlMain(a, svelte),
      htmlMain(b, svelte, true),
    ]);
    expect(one.html).toContain(".first_span");
    expect(one.html).not.toContain(".second_span");
    expect(two.textStyles).toContain("Beta");
    expect(two.textStyles).not.toContain("Alpha");
  });

  it("exports a frame background from the live layer without baking in its children", async () => {
    const leaf = {
      id: "2:2",
      name: "Foreground",
      type: "RECTANGLE",
      visible: true,
      absoluteBoundingBox: box,
    };
    const doc = {
      id: "2:1",
      name: "Photo",
      type: "FRAME",
      absoluteBoundingBox: box,
      children: [leaf],
      fills: [{ type: "IMAGE", imageRef: "photo", scaleMode: "FILL" }],
    };
    const child = liveLayer(leaf);
    const frame = { ...liveLayer(doc), children: [child] };
    const exportAsync = vi.fn<() => Promise<Uint8Array>>(async () => {
      expect(child.visible).toBe(false);
      return Uint8Array.of(1, 2, 3);
    });
    vi.stubGlobal("figma", {
      mixed: Symbol(),
      ui: { postMessage: vi.fn<() => void>() },
      getNodeByIdAsync: async () => ({ ...frame, exportAsync }),
      base64Encode: (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)),
    });
    const nodes = await nodesToJSON(asSelection(frame), settings);
    const html = await convertToCode(nodes, { ...settings, embedImages: true });
    expect(html).toContain("data:image/png;base64,AQID");
    expect(exportAsync).toHaveBeenCalledOnce();
    expect(child.visible).toBe(true);
  });

  it("restores layers synchronously when Figma closes an unfinished export", async () => {
    const children = [{ visible: true }, { visible: false }];
    let finish!: (bytes: Uint8Array) => void;
    const pending = new Promise<Uint8Array>((resolve) => {
      finish = resolve;
    });
    const node = { children, exportAsync: () => pending };
    const exporting = exportNodeAsPNG(node as unknown as FrameNode, true);
    expect(children.map((child) => child.visible)).toEqual([false, false]);
    restoreExportVisibility();
    expect(children.map((child) => child.visible)).toEqual([true, false]);
    children[0].visible = false;
    finish(new Uint8Array());
    await exporting;
    expect(children[0].visible).toBe(false);
  });

  it("restores visibility after a rejected image export and preserves hidden layers", async () => {
    const children = [{ visible: true }, { visible: false }];
    const frame = {
      children,
      exportAsync: async () => {
        expect(children.map((child) => child.visible)).toEqual([false, false]);
        throw new Error("export failed");
      },
    };
    await expect(
      exportNodeAsPNG(frame as unknown as FrameNode, true),
    ).rejects.toThrow("export failed");
    expect(children.map((child) => child.visible)).toEqual([true, false]);
  });
});

it("exports a selected fill-sized layer at its measured dimensions", async () => {
  const root = liveLayer({
    id: "5:1",
    type: "RECTANGLE",
    name: "Fill child",
    absoluteBoundingBox: box,
    layoutSizingHorizontal: "FILL",
    layoutSizingVertical: "FILL",
    fills: [solid],
  });
  const nodes = await nodesToJSON(asSelection(root), settings);
  const html = await convertToCode(nodes, settings);
  expect(html).toContain("width: 120px; height: 40px");
  const tw = await convertToCode(nodes, {
    ...settings,
    framework: "Tailwind",
    roundTailwindValues: false,
  });
  expect(tw).not.toMatch(/size-lf-stretch|self-stretch|size-"/);
  expect(tw).toMatch(/w-\S+ h-/);
});

it("chooses styled image elements from visible fills and preserves container children", async () => {
  const picture = { type: "IMAGE", imageRef: "photo", scaleMode: "FILL" };
  const doc = {
    id: "5:2",
    type: "RECTANGLE",
    name: "Cover",
    absoluteBoundingBox: box,
    fills: [picture],
  };
  const frame = {
    id: "5:3",
    type: "FRAME",
    name: "Image gallery",
    absoluteBoundingBox: box,
    children: [doc],
  };
  const nodes = await nodesToJSON(
    asSelection({ ...liveLayer(frame), children: [liveLayer(doc)] }),
    settings,
  );
  const styled = await convertToCode(nodes, {
    ...settings,
    htmlGenerationMode: "styled-components",
  });
  expect(styled).toMatch(/const StyledCover = styled\.img/);
  expect(styled).toMatch(/const StyledImagegallery = styled\.div/i);
  const invisible = await nodesToJSON(
    asSelection(
      liveLayer({ ...doc, fills: [{ ...picture, visible: false }, solid] }),
    ),
    settings,
  );
  expect(await convertToCode(invisible, settings)).not.toContain("<img");
});

it("preserves grid tracks, cell spans, gaps and placement in web output and native fallback", async () => {
  const tile = {
    id: "6:2",
    type: "RECTANGLE",
    name: "Tile",
    absoluteBoundingBox: { x: 40, y: 55, width: 30, height: 20 },
    fills: [solid],
    layoutSizingHorizontal: "FILL",
  };
  const frame = {
    id: "6:1",
    type: "FRAME",
    name: "Grid",
    layoutMode: "GRID",
    absoluteBoundingBox: box,
    children: [tile],
  };
  const root = {
    ...liveLayer(frame),
    gridColumnSizes: [
      { type: "FIXED", value: 80 },
      { type: "FLEX", value: 2 },
    ],
    gridRowSizes: [{ type: "HUG" }, { type: "FLEX", value: 1 }],
    gridRowGap: 6,
    gridColumnGap: 10,
    children: [
      {
        ...liveLayer(tile),
        gridRowAnchorIndex: 1,
        gridColumnAnchorIndex: 0,
        gridRowSpan: 1,
        gridColumnSpan: 2,
        gridChildHorizontalAlign: "CENTER",
        gridChildVerticalAlign: "MAX",
      },
    ],
  };
  const nodes = await nodesToJSON(asSelection(root), settings);
  const html = await convertToCode(nodes, settings);
  for (const css of [
    "display: grid",
    "grid-template-columns: 80px minmax(0,2fr)",
    "fit-content(100%)",
    "row-gap: 6px",
    "column-gap: 10px",
    "grid-column: 1 / span 2",
    "grid-row: 2 / span 1",
    "justify-self: center",
    "align-self: end",
    "width: 100%",
  ])
    expect(html).toContain(css);
  const tw = await convertToCode(nodes, {
    ...settings,
    framework: "Tailwind",
    customTailwindPrefix: "tw",
  });
  expect(tw).toContain("tw:[grid-template-columns:80px_minmax(0,2fr)]");
  expect(tw).toContain("tw:[grid-column:1_/_span_2]");
  const native = { ...settings, framework: "Flutter" as const };
  const nativeNodes = await nodesToJSON(asSelection(root), native);
  const dart = await convertToCode(nativeNodes, native);
  expect(dart).toContain("Stack(");
  expect(dart).toContain("left: 30");
  expect(dart).toContain("top: 35");
});

it("keeps pixel leading and negative tracking in generated React text", async () => {
  vi.stubGlobal("figma", { mixed: Symbol() });
  const layer = caption("Tight");
  const nodes = await nodesToJSON(
    asSelection({
      ...layer,
      getStyledTextSegments: () =>
        layer.getStyledTextSegments().map((segment) => ({
          ...segment,
          lineHeight: { unit: "PIXELS", value: 23 },
          letterSpacing: { unit: "PIXELS", value: -0.8 },
        })),
    }),
    settings,
  );
  const jsx = await convertToCode(nodes, {
    ...settings,
    htmlGenerationMode: "jsx",
  });
  expect(jsx).toContain('lineHeight: "23px"');
  expect(jsx).toContain("letterSpacing: -0.80");
  const tw = await convertToCode(nodes, { ...settings, framework: "Tailwind" });
  expect(tw).toContain("tracking-[-0.80px]");
});
