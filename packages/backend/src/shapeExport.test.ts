import { expect, it } from "vitest";
import { defaultPluginSettings as settings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { renderSelection } from "./common/retrieveUI/convertToCode";

const bounds = { x: 0, y: 0, width: 100, height: 40 };
const red = { type: "SOLID", color: { r: 1, g: 0, b: 0 } };
const layer = {
  id: "1:1",
  name: "Shape",
  type: "RECTANGLE",
  absoluteBoundingBox: bounds,
  fills: [red],
};

function live(doc: Omit<typeof layer, "fills">, fields: object = {}) {
  return {
    ...doc,
    width: doc.absoluteBoundingBox.width,
    height: doc.absoluteBoundingBox.height,
    absoluteTransform: [
      [1, 0, doc.absoluteBoundingBox.x],
      [0, 1, doc.absoluteBoundingBox.y],
    ],
    exportAsync: async () => ({ document: structuredClone(doc) }),
    ...fields,
  } as unknown as SceneNode;
}

it("pairs REST regular polygons with live polygon layers and draws the triangle", async () => {
  const polygon = live(
    { ...layer, type: "REGULAR_POLYGON" },
    { type: "POLYGON", pointCount: 3 },
  );
  const nodes = await nodesToJSON([polygon], settings);
  const { code, diagnostics } = await renderSelection(nodes, settings);
  expect(code).toContain('d="M0.5 0 L1 1 L0 1 Z"');
  expect(diagnostics).toEqual([]);
});

async function maskedSelection(properties: object, liveMask: object = {}) {
  const mask = { ...layer, isMask: true, ...properties };
  const content = { ...layer, id: "1:2", name: "Photo" };
  const frame = {
    ...layer,
    type: "FRAME",
    id: "1:0",
    name: "Card",
    fills: [],
    children: [mask, content],
  };
  return nodesToJSON(
    [live(frame, { children: [live(mask, liveMask), live(content)] })],
    settings,
  );
}

it("uses the filled geometry of a vector mask regardless of its paint or effects", async () => {
  const nodes = await maskedSelection({
    maskType: "VECTOR",
    fills: [
      {
        type: "GRADIENT_LINEAR",
        opacity: 0.3,
        gradientStops: [
          { position: 0, color: { ...red.color, a: 0 } },
          { position: 1, color: { ...red.color, a: 1 } },
        ],
        gradientHandlePositions: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 0, y: 1 },
        ],
      },
    ],
    effects: [{ type: "LAYER_BLUR", visible: true, radius: 8 }],
  });
  for (const [framework, clip] of [
    ["HTML", "clip-path: inset("],
    ["Tailwind", "clipPath: "],
    ["SwiftUI", ".clipShape("],
    ["Compose", "GenericShape {"],
    ["Flutter", "ShapeBorderClipper("],
  ] as const) {
    const result = await renderSelection(nodes, { ...settings, framework });
    expect(result.diagnostics).toEqual([]);
    expect(result.code).toContain(clip);
  }
});

it("rotates rounded mask corners around the layer origin in parent coordinates", async () => {
  const nodes = await maskedSelection(
    { rectangleCornerRadii: [5, 10, 0, 0] },
    {
      absoluteTransform: [
        [0, -1, 60],
        [1, 0, 0],
      ],
    },
  );
  for (const framework of ["HTML", "Tailwind"] as const) {
    const result = await renderSelection(nodes, { ...settings, framework });
    expect(result.diagnostics).toEqual([]);
    expect(result.code).toContain(
      "M60 5 L60 90 C60 95.522847 55.522847 100 50 100",
    );
  }
});

it("applies combined solid mask alpha to the clipped group and ignores hidden effects", async () => {
  const half = { ...red, opacity: 0.5 };
  const nodes = await maskedSelection({
    maskType: "ALPHA",
    opacity: 0.5,
    fills: [half, half],
    effects: [{ type: "LAYER_BLUR", visible: false, radius: 8 }],
  });
  for (const framework of ["HTML", "Tailwind"] as const) {
    const result = await renderSelection(nodes, {
      ...settings,
      framework,
      showLayerNames: true,
    });
    expect(result.diagnostics).toEqual([]);
    expect(result.code).toMatch(/clip(?:-p|P)ath:[^>]+opacity: "?0\.375/);
    expect(result.code).not.toContain('data-layer="Shape"');
    expect(result.code).toContain('data-layer="Photo"');
  }
});

it("stops a fully transparent vector mask at a clipping frame", async () => {
  const mask = {
    ...layer,
    isMask: true,
    maskType: "VECTOR",
    fills: [{ ...red, opacity: 0 }],
  };
  const hidden = { ...layer, id: "1:2", name: "Hidden" };
  const boundary = {
    ...layer,
    id: "1:3",
    name: "Boundary",
    type: "FRAME",
    clipsContent: true,
    children: [],
  };
  const after = { ...layer, id: "1:4", name: "After" };
  const children = [mask, hidden, boundary, after];
  const frame = { ...layer, id: "1:0", type: "FRAME", children };
  const nodes = await nodesToJSON(
    [live(frame, { children: children.map((child) => live(child)) })],
    settings,
  );
  for (const framework of ["HTML", "Tailwind"] as const) {
    const { code } = await renderSelection(nodes, {
      ...settings,
      framework,
      showLayerNames: true,
    });
    expect(code).not.toContain('data-layer="Hidden"');
    expect(code).toContain('data-layer="Boundary"');
    expect(code).toContain('data-layer="After"');
  }
});

it("composites mask brightness before layer opacity and preserves uniform gradient alpha", async () => {
  const white = { ...red, color: { r: 1, g: 1, b: 1 } };
  const black = { ...red, color: { r: 0, g: 0, b: 0 }, opacity: 0.5 };
  const masks = [
    { maskType: "LUMINANCE", opacity: 0.5, fills: [white, black] },
    {
      maskType: "ALPHA",
      fills: [
        {
          type: "GRADIENT_LINEAR",
          opacity: 0.5,
          gradientStops: [
            { position: 0, color: { ...red.color, a: 0.5 } },
            { position: 1, color: { ...white.color, a: 0.5 } },
          ],
          gradientHandlePositions: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 0, y: 1 },
          ],
        },
      ],
    },
  ];
  for (const mask of masks) {
    const nodes = await maskedSelection(mask);
    for (const [framework, opacity] of [
      ["HTML", "opacity: 0.25"],
      ["Tailwind", 'opacity: "0.25"'],
      ["SwiftUI", ".opacity(0.25)"],
      ["Compose", ".alpha(0.25f)"],
      ["Flutter", "opacity: 0.25"],
    ] as const) {
      const result = await renderSelection(nodes, { ...settings, framework });
      expect(result.diagnostics).toEqual([]);
      expect(result.code).toContain(opacity);
    }
  }
});

it("positions web gradient masks within the authored layer and reports unsupported native fades", async () => {
  for (const [maskType, gradientType, expected] of [
    [
      "ALPHA",
      "GRADIENT_LINEAR",
      "linear-gradient(90deg, rgba(255, 0, 0, 0) 0%, white 100%)",
    ],
    [
      "LUMINANCE",
      "GRADIENT_RADIAL",
      "radial-gradient(ellipse 50.00% 50.00% at 50.00% 50.00%",
    ],
  ] as const) {
    const nodes = await maskedSelection({
      maskType,
      absoluteBoundingBox: { x: 12, y: 3, width: 70, height: 30 },
      opacity: 0.5,
      fills: [
        {
          type: gradientType,
          opacity: 0.5,
          gradientStops: [
            {
              position: 0,
              color: { ...red.color, a: maskType === "ALPHA" ? 0 : 1 },
            },
            { position: 1, color: { r: 1, g: 1, b: 1, a: 1 } },
          ],
          gradientHandlePositions: [
            { x: gradientType === "GRADIENT_LINEAR" ? 0 : 0.5, y: 0.5 },
            { x: 1, y: 0.5 },
            { x: gradientType === "GRADIENT_LINEAR" ? 0 : 0.5, y: 1 },
          ],
        },
      ],
    });
    for (const framework of ["HTML", "Tailwind"] as const) {
      const result = await renderSelection(nodes, { ...settings, framework });
      expect(result.diagnostics).toEqual([]);
      expect(result.code).toContain(expected);
      expect(result.code).toMatch(/mask(?:-p|P)osition: "?12px 3px/);
      expect(result.code).toMatch(/mask(?:-s|S)ize: "?70px 30px/);
      expect(result.code).toMatch(/opacity: "?0\.25/);
      expect(result.code).toContain(maskType.toLowerCase());
    }
    const native = await renderSelection(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(native.diagnostics).toContain(
      "Shape: Compose does not preserve this clipping mask.",
    );
  }
});
