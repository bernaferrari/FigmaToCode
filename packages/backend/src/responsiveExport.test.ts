import { expect, it } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { textRunLineHeight } from "./common/commonTextHeightSpacing";
import {
  convertToCode,
  renderSelection,
} from "./common/retrieveUI/convertToCode";

const settings = { ...defaultPluginSettings, useColorVariables: false };
const box = { x: 0, y: 0, width: 320, height: 80 };

function live(doc: {
  id: string;
  name: string;
  type: string;
  absoluteBoundingBox: Rect;
}) {
  return {
    ...doc,
    width: doc.absoluteBoundingBox.width,
    height: doc.absoluteBoundingBox.height,
    absoluteTransform: [
      [1, 0, doc.absoluteBoundingBox.x],
      [0, 1, doc.absoluteBoundingBox.y],
    ],
    exportAsync: async () => ({ document: structuredClone(doc) }),
  };
}

it("uses named container breakpoints in every target and leaves unrelated frames independent", async () => {
  const frames = [800, 360, 600].map((width) =>
    live({
      id: `frame:${width}`,
      name: `Catalog @ ${width}px`,
      type: "FRAME",
      absoluteBoundingBox: { ...box, width },
    }),
  );
  const nodes = await nodesToJSON(frames as unknown as SceneNode[], settings);
  for (const mode of ["html", "jsx", "svelte", "styled-components"] as const) {
    const code = await convertToCode(nodes, {
      ...settings,
      htmlGenerationMode: mode,
    });
    expect(code).toContain("inline-size");
    expect(code).toContain("(min-width: 600px)");
    expect(code.indexOf("(min-width: 600px)")).toBeLessThan(
      code.indexOf("(min-width: 800px)"),
    );
    expect(code).not.toContain("(min-width: 360px)");
  }
  const tailwind = await convertToCode(nodes, {
    ...settings,
    framework: "Tailwind",
  });
  expect(tailwind).toContain("(min-width: 800px)");
  const compose = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
    composeGenerationMode: "screen",
  });
  expect(compose).toContain("fun CatalogScreen()");
  expect(compose).toContain("maxWidth >= 600.dp");
  const flutter = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  expect(flutter).toContain(">= 800 =>");
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain("ViewThatFits(in: .horizontal)");
  expect(swift).toContain("minWidth: 600");
  for (const name of ["Other @ 600px", "Catalog @ 800px", "Plain frame"]) {
    const independent = nodes.map((node, index) =>
      index === 1 ? { ...node, name } : node,
    );
    expect(await convertToCode(independent, settings)).not.toContain(
      "data-figma-responsive",
    );
  }
});

it("uses automatic placement only for grids that opt in and preserves custom row sizes", async () => {
  const child = {
    id: "tile",
    name: "Tile",
    type: "RECTANGLE",
    absoluteBoundingBox: box,
  };
  const frame = {
    id: "grid",
    name: "Grid",
    type: "FRAME",
    absoluteBoundingBox: box,
    layoutMode: "GRID",
    children: [child],
  };
  const root = {
    ...live(frame),
    gridAutoTracks: "ROWS",
    gridItemsPositioning: "ROW_AUTO_FLOW",
    gridColumnSizes: [
      { type: "FLEX", value: 1 },
      { type: "FLEX", value: 1 },
    ],
    gridRowSizes: [{ type: "FIXED", value: 24 }, { type: "HUG" }],
    gridRowGap: 6,
    gridColumnGap: 8,
    children: [
      {
        ...live(child),
        gridRowAnchorIndex: 0,
        gridColumnAnchorIndex: 0,
        gridRowSpan: 1,
        gridColumnSpan: 2,
        gridChildHorizontalAlign: "CENTER",
        gridChildVerticalAlign: "MAX",
      },
    ],
  };
  const [node] = await nodesToJSON([root as unknown as SceneNode], settings);
  expect(await convertToCode([node], settings)).toContain(
    "grid-template-rows: 24px",
  );
  expect(await convertToCode([node], settings)).toContain(
    "grid-column: span 2",
  );
  expect(
    await convertToCode([node], { ...settings, framework: "Tailwind" }),
  ).toContain("[grid-auto-flow:row]");
  const kotlin = await convertToCode([node], {
    ...settings,
    framework: "Compose",
  });
  expect(kotlin).toContain("gridItem(columnSpan = 2");
  expect(kotlin).not.toContain("row(GridTrackSize.Auto)");
  const flutter = await renderSelection([node], {
    ...settings,
    framework: "Flutter",
  });
  expect(flutter.code).not.toContain("columnStart:");
  expect(flutter.code).toContain("rowSizes: [24.px]");
  expect(flutter.code).toContain("figmaAutomaticGrid(");
  const reverse = await nodesToJSON(
    [
      {
        ...root,
        itemReverseZIndex: true,
        exportAsync: async () => ({
          document: { ...frame, itemReverseZIndex: true },
        }),
      } as unknown as SceneNode,
    ],
    settings,
  );
  const reversed = await renderSelection(reverse, {
    ...settings,
    framework: "Flutter",
  });
  expect(reversed.code).toContain("reversePaintOrder: true");
  expect(reversed.code).toContain("figmaAutomaticGrid(");
  const swift = await convertToCode([node], {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain("rows: [.fixed(24)]");
  expect(swift).toContain("automatic: true");
  const manual = { ...root, gridItemsPositioning: "MANUAL" };
  const manualNodes = await nodesToJSON(
    [manual as unknown as SceneNode],
    settings,
  );
  expect(await convertToCode(manualNodes, settings)).toContain(
    "grid-column: 1 / span 2",
  );
  expect(
    await convertToCode(manualNodes, { ...settings, framework: "Compose" }),
  ).toContain("gridItem(row = 1, column = 1");
});

it("preserves mixed paragraph styles, nested lists and links in web output", async () => {
  const formats = [
    {
      characters: "An ",
      fontName: {
        family: "Inter",
        style: "Regular",
        variationSettings: { wght: 550 },
      },
      paragraphIndent: 12,
      paragraphSpacing: 8,
      textWrapStyle: "BALANCE",
    },
    {
      characters: "intro\n",
      hyperlink: { type: "URL", value: "https://example.com" },
    },
    {
      characters: "Parent\n",
      listOptions: { type: "ORDERED" },
      listSpacing: 5,
    },
    {
      characters: "Nested\n",
      listOptions: { type: "UNORDERED" },
      indentation: 1,
    },
    { characters: "Sibling", listOptions: { type: "ORDERED" } },
  ];
  const characters = formats.map((run) => run.characters).join("");
  const node = live({
    id: "notes",
    name: "Notes",
    type: "TEXT",
    absoluteBoundingBox: box,
  });
  let position = 0;
  const text = {
    ...node,
    getStyledTextSegments: () =>
      formats.map((format) => {
        const start = position;
        position += format.characters.length;
        return {
          start,
          end: position,
          fills: [],
          fontName: { family: "Inter", style: "Regular" },
          fontSize: 16,
          fontWeight: 400,
          lineHeight: { unit: "PIXELS", value: 20 },
          letterSpacing: { unit: "PIXELS", value: 0 },
          listOptions: { type: "NONE" },
          indentation: 0,
          openTypeFeatures: {},
          textDecoration: "NONE",
          textCase: "ORIGINAL",
          ...format,
        };
      }),
    exportAsync: async () => ({
      document: {
        ...node,
        characters,
        style: {
          textAlignHorizontal: "LEFT",
          textAlignVertical: "TOP",
          textAutoResize: "HEIGHT",
        },
      },
    }),
  };
  const nodes = await nodesToJSON([text as unknown as SceneNode], settings);
  for (const framework of ["HTML", "Tailwind"] as const) {
    const html = await convertToCode(nodes, {
      ...settings,
      framework,
      tailwindGenerationMode: "html",
    });
    expect(html).toContain("text-indent: 12px");
    expect(html).toContain("margin-block-end: 8px");
    expect(html).toContain("text-wrap: balance");
    expect(html).toMatch(
      /<p[^>]*>.*An .*<a href="https:\/\/example.com".*intro.*<\/p>/,
    );
    expect(html).toMatch(
      /<ol[^>]*><li[^>]*>.*Parent.*<ul[^>]*><li[^>]*>.*Nested.*<\/ul><\/li><li[^>]*>.*Sibling.*<\/ol>/,
    );
  }
  const flutter = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  expect(flutter).toContain("WidgetSpan(child: SizedBox(width: 12))");
  expect(flutter).toContain("bottom: 8");
  const compose = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  expect(compose).toContain('append("2. ")');
  expect(compose).toContain("firstLine = 12.sp");
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain("padding(.bottom, 8)");
  expect(swift).toContain("0x77676874: 550");

  const [layer] = nodes;
  if (layer.type !== "TEXT") throw new Error("Expected normalized text");
  const truncated = {
    ...layer,
    textTruncation: "ENDING" as const,
    maxLines: 2,
  };
  for (const [framework, limit] of [
    ["Flutter", "maxLines: 2"],
    ["Compose", "maxLines = 2"],
    ["SwiftUI", ".lineLimit(2)"],
  ] as const) {
    const result = await renderSelection([truncated], {
      ...settings,
      framework,
    });
    expect(result.code).toContain(limit);
    expect(result.code).toMatch(/["']2\. ["']/);
    expect(result.code).not.toMatch(/VStack\(|Column\(/);
  }
  const first = {
    ...layer.styledTextSegments[0],
    lineHeight: { unit: "AUTO" as const },
  };
  const altered = {
    ...first,
    fontName: { ...first.fontName, variationSettings: { wght: 560 } },
  };
  const autoHeight = {
    ...layer,
    lineHeightPx: 21,
    styledTextSegments: [first, altered],
  };
  expect(textRunLineHeight(autoHeight, first)).toBe(21);
  expect(textRunLineHeight(autoHeight, altered)).toBeUndefined();
});
