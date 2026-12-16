import { expect, it, vi, afterEach } from "vitest";
import type { PluginSettings } from "types";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { convertToCode } from "./common/retrieveUI/convertToCode";

const stops = [
  { position: 0, color: { r: 1, g: 0, b: 0, a: 1 } },
  { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } },
];
const linear = {
  type: "GRADIENT_LINEAR",
  gradientStops: stops,
  gradientHandlePositions: [
    { x: 0.5, y: 1 },
    { x: 0.5, y: 0 },
    { x: 1, y: 1 },
  ],
};
async function exportPaint(
  paint: object,
  options: Partial<PluginSettings> = {},
) {
  const settings = {
    ...defaultPluginSettings,
    useColorVariables: false,
    roundTailwindColors: false,
    ...options,
  };
  return exportPanel(
    { fills: Array.isArray(paint) ? paint : [paint] },
    settings,
  );
}

async function exportPanel(
  properties: object,
  settings: PluginSettings,
  size = { width: 200, height: 100 },
) {
  const doc = { type: "RECTANGLE", id: "1:1", name: "Panel", ...properties };
  const node = {
    ...doc,
    ...size,
    exportAsync: async () => ({ document: doc }),
  };
  return convertToCode(
    await nodesToJSON([node as unknown as SceneNode], settings),
    settings,
  );
}

it("preserves upward gradients with off-center stops and prefixed utilities", async () => {
  const fill = {
    ...linear,
    gradientStops: [{ ...stops[0], position: 0.2345 }, stops[1]],
  };
  for (const useTailwind4 of [true, false]) {
    const code = await exportPaint(fill, {
      framework: "Tailwind",
      useTailwind4,
      customTailwindPrefix: "tw-",
    });
    const prefix = useTailwind4 ? "tw:" : "tw-";
    expect(code).toContain(
      prefix + (useTailwind4 ? "bg-linear-to-t" : "bg-gradient-to-t"),
    );
    expect(code).toContain(prefix + "from-[23.45%]");
  }
});

it("keeps intermediate colors and alpha in four-stop gradients", async () => {
  const fill = {
    ...linear,
    opacity: 0.5,
    gradientStops: [
      stops[0],
      { position: 0.2, color: { r: 1, g: 1, b: 1, a: 1 } },
      { position: 0.75, color: { r: 0, g: 1, b: 0, a: 0.5 } },
      stops[1],
    ],
  };
  const code = await exportPaint(fill, { framework: "Tailwind" });
  expect(code).toContain("rgba(0,_255,_0,_0.25)_75%");
  expect(code).toContain("rgba(255,_255,_255,_0.50)_20%");
});

it("projects partial and diagonal linear handles onto the CSS gradient line", async () => {
  const horizontal = {
    ...linear,
    gradientHandlePositions: [
      { x: 0.25, y: 0.5 },
      { x: 0.75, y: 0.5 },
      { x: 0.25, y: 1 },
    ],
  };
  expect(await exportPaint(horizontal)).toContain(
    "linear-gradient(90deg, #FF0000 25%, #0000FF 75%)",
  );
  const diagonal = {
    ...linear,
    gradientHandlePositions: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      // In a 200 × 100 box (-50, 100) is perpendicular to (200, 100).
      { x: -0.25, y: 1 },
    ],
  };
  expect(await exportPaint(diagonal)).toContain("linear-gradient(116.5651deg");
  expect(await exportPaint(diagonal, { framework: "Tailwind" })).toContain(
    "linear-gradient(116.5651deg",
  );
});

it("keeps the color constant along the third handle of a sheared gradient", async () => {
  const fill = {
    ...linear,
    gradientHandlePositions: [
      { x: 0, y: 0.75 },
      { x: 1, y: 0.25 },
      { x: 0, y: 1.25 },
    ],
  };
  expect(await exportPaint(fill)).toContain(
    "linear-gradient(90deg, #FF0000 0%, #0000FF 100%)",
  );
  const dart = await exportPaint(fill, { framework: "Flutter" });
  expect(dart).toContain("begin: Alignment(-1, 0.50)");
  expect(dart).toContain("end: Alignment(1, 0.50)");
});

it("projects a skewed cross axis in pixels on a 200 × 100 layer", async () => {
  const fill = {
    ...linear,
    gradientHandlePositions: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0.5, y: 1 },
    ],
  };
  // The normal to (100, 100) ends at (100, -100), outside the layer.
  expect(await exportPaint(fill)).toContain(
    "linear-gradient(45deg, #FF0000 33.3333%, #0000FF 100%)",
  );
  expect(await exportPaint(fill, { framework: "Flutter" })).toContain(
    "end: Alignment(0, -3)",
  );
});

it("falls back to the authored axis for missing or collinear cross handles", async () => {
  const axis = [
    { x: 0.25, y: 0.5 },
    { x: 0.75, y: 0.5 },
  ];
  for (const gradientHandlePositions of [axis, [...axis, { x: 1, y: 0.5 }]]) {
    const fill = { ...linear, gradientHandlePositions };
    expect(await exportPaint(fill)).toContain(
      "linear-gradient(90deg, #FF0000 25%, #0000FF 75%)",
    );
    expect(await exportPaint(fill, { framework: "Flutter" })).toContain(
      "end: Alignment(0.50, 0)",
    );
  }
});

async function exportText(fills: object[], framework: "HTML" | "Tailwind") {
  const settings = {
    ...defaultPluginSettings,
    framework,
    useColorVariables: false,
    roundTailwindColors: false,
  };
  const doc = {
    type: "TEXT",
    id: "1:2",
    name: "Label",
    characters: "Hello",
    fills: [],
  };
  const node = {
    ...doc,
    width: 200,
    height: 100,
    exportAsync: async () => ({ document: doc }),
    getStyledTextSegments: () => [
      {
        characters: "Hello",
        start: 0,
        end: 5,
        fontName: { family: "Inter", style: "Regular" },
        fontSize: 16,
        fontWeight: 400,
        letterSpacing: { unit: "PIXELS", value: 0 },
        lineHeight: { unit: "AUTO" },
        textCase: "ORIGINAL",
        textDecoration: "NONE",
        openTypeFeatures: {},
        fills,
      },
    ],
  };
  return convertToCode(
    await nodesToJSON([node as unknown as SceneNode], settings),
    settings,
  );
}

it("clips the gradient to glyphs and preserves its opacity", async () => {
  const fill = {
    ...linear,
    gradientTransform: [
      [1, 0, 0],
      [0, 1, 0],
    ],
    opacity: 0.5,
  };
  const html = await exportText([fill], "HTML");
  expect(html).toContain("background-clip: text");
  expect(html).toContain("rgba(0, 0, 255, 0.50)");
  const tw = await exportText([fill], "Tailwind");
  expect(tw).toContain("bg-clip-text");
  expect(tw).toContain("to-[#0000ff]/50");
});

it("leaves unpainted text invisible while retaining its layout", async () => {
  expect(await exportText([], "HTML")).toContain("color: transparent");
  expect(await exportText([], "Tailwind")).toContain("text-transparent");
});

afterEach(() => vi.unstubAllGlobals());

const bound = {
  type: "SOLID",
  color: { r: 1, g: 0, b: 0 },
  opacity: 0.5,
  boundVariables: { color: { type: "VARIABLE_ALIAS", id: "VariableID:12:34" } },
};

it("uses the resolved paint if a library variable cannot be read", async () => {
  vi.stubGlobal("figma", {
    variables: {
      getVariableByIdAsync: async () => {
        throw new Error("Library unavailable");
      },
    },
  });
  expect(await exportPaint(bound, { useColorVariables: true })).toContain(
    "rgba(255, 0, 0, 0.50)",
  );
});

it("applies paint opacity to both themed colors and their fallbacks", async () => {
  vi.stubGlobal("figma", {
    variables: {
      getVariableByIdAsync: async () => ({ name: "Brand/Red (base)" }),
    },
  });
  const code = await exportPaint(bound, {
    useColorVariables: true,
    framework: "Tailwind",
    imagePlaceholderMode: { assetPrefix: "ASSET" },
  });
  expect(code).toContain(
    "bg-[color:color-mix(in_srgb,_var(--Brand-Red-base,#ff0000)_50%,_transparent)]",
  );
  expect(await exportPaint(bound, { useColorVariables: true })).toContain(
    "color-mix(in srgb, var(--Brand-Red-base, #FF0000) 50%, transparent)",
  );
  expect(
    await exportPaint(bound, {
      useColorVariables: true,
      framework: "Tailwind",
    }),
  ).toContain("bg-Brand-Red-base/50");
});

it("uses the horizontal and vertical extents of rotated radial handles", async () => {
  const radial = {
    ...linear,
    type: "GRADIENT_RADIAL",
    gradientHandlePositions: [
      { x: 0.5, y: 0.5 },
      { x: 0.5, y: 0.9 },
      { x: 0.3, y: 0.5 },
    ],
  };
  expect(await exportPaint(radial)).toContain("ellipse 20.00% 40.00%");
  expect(await exportPaint(radial, { framework: "Tailwind" })).toContain(
    "ellipse_20.00%_40.00%",
  );
});

it("keeps the exact design color when v4 changed the palette", async () => {
  const red = {
    type: "SOLID",
    color: { r: 239 / 255, g: 68 / 255, b: 68 / 255 },
  };
  expect(
    await exportPaint(red, { framework: "Tailwind", useTailwind4: true }),
  ).toContain("bg-[#ef4444]");
});

it.each([true, false])(
  "retains translucent overlays and their background in Tailwind (v4 %s)",
  async (useTailwind4) => {
    const code = await exportPaint(
      [
        { type: "SOLID", color: { r: 1, g: 1, b: 1 } },
        {
          type: "SOLID",
          color: { r: 0, g: 0, b: 0 },
          opacity: 0.5,
          blendMode: "MULTIPLY",
        },
      ],
      { framework: "Tailwind", useTailwind4 },
    );
    expect(code).toContain(
      "linear-gradient(0deg, rgba(0, 0, 0, 0.50) 0%, rgba(0, 0, 0, 0.50) 100%), white",
    );
    expect(code).toContain("backgroundBlendMode");
    expect(code).not.toContain("bg-black");
  },
);

it.each([true, false])(
  "keeps finite radii and rounds strokes to valid utilities (v4 %s)",
  async (useTailwind4) => {
    const code = await exportPanel(
      {
        cornerRadius: 160,
        strokeWeight: 0.99,
        strokeAlign: "INSIDE",
        strokes: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }],
      },
      { ...defaultPluginSettings, framework: "Tailwind", useTailwind4 },
      { width: 600, height: 600 },
    );
    expect(code).toContain("rounded-[160px]");
    expect(code).toMatch(/\sborder[ "]/);
  },
);
