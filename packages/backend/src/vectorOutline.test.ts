import { expect, it } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { renderSelection } from "./common/retrieveUI/convertToCode";
import { shapeOutline, svgPathData } from "./common/shapeOutline";

const cutout: VectorPath = {
  windingRule: "NONZERO",
  data: "M80 64 L0 64 L0 0 L80 0 L80 64 Z M20 16 L20 48 L60 48 L60 16 L20 16 Z",
};
const left: VectorPath = {
  windingRule: "NONZERO",
  data: "M 0 0 L 34 0 L 34 64 L 0 64 L 0 0 Z",
};
const right: VectorPath = {
  windingRule: "EVENODD",
  data: "M 46 0 L 80 0 L 80 64 L 46 64 L 46 0 Z",
};

async function normalize(paths: VectorPaths, isBoolean = false) {
  const document = {
    id: "1:2",
    name: "Artwork",
    fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0 } }],
    absoluteBoundingBox: { x: 0, y: 0, width: 80, height: 64 },
    ...(isBoolean
      ? { type: "BOOLEAN_OPERATION", fillGeometry: paths }
      : { type: "VECTOR", vectorPaths: paths }),
  };
  const live = {
    ...document,
    width: 80,
    height: 64,
    exportAsync: async () => ({ document }),
  };
  return nodesToJSON([live as unknown as SceneNode], {
    ...defaultPluginSettings,
    embedVectors: false,
  });
}

it.each([
  [
    "HTML",
    [
      'd="M1 1 L0 1 L0 0 L1 0 L1 1 Z M0.25 0.25 L0.25 0.75 L0.75 0.75 L0.75 0.25 L0.25 0.25 Z"',
    ],
    [
      'd="M0 0 L0.425 0 L0.425 1 L0 1 L0 0 Z M0.575 0 L1 0 L1 1 L0.575 1 L0.575 0 Z"',
    ],
  ],
  [
    "Flutter",
    [
      "..moveTo(rect.left + rect.width * 0.25, rect.top + rect.height * 0.25)",
      "..lineTo(rect.left + rect.width * 0.25, rect.top + rect.height * 0.75)",
    ],
    [
      "..lineTo(rect.left + rect.width * 0.425,",
      "..moveTo(rect.left + rect.width * 0.575,",
    ],
  ],
] as const)(
  "exports compact boolean cutouts and separated mixed-rule regions in %s",
  async (framework, cutoutTokens, pairTokens) => {
    const settings = {
      ...defaultPluginSettings,
      framework,
      embedVectors: false,
    };
    const hole = await renderSelection(
      await normalize([cutout], true),
      settings,
    );
    const pair = await renderSelection(
      await normalize([left, right]),
      settings,
    );
    expect(hole.diagnostics).toEqual([]);
    expect(pair.diagnostics).toEqual([]);
    for (const token of cutoutTokens) expect(hole.code).toContain(token);
    for (const token of pairTokens) expect(pair.code).toContain(token);
  },
);

it("respects a compound contour's fill rule in either path order", async () => {
  const ring = { ...right, data: right.data + "M48 8L76 8L76 56L48 56Z" };
  for (const paths of [
    [left, ring],
    [ring, left],
  ]) {
    const [node] = await normalize(paths);
    expect(shapeOutline(node)?.evenOdd).toBe(true);
  }
});

it("reads packed coordinates, signed exponents, curves and implicit lines", async () => {
  const [node] = await normalize([
    { ...left, data: "M0,0 8e1-1.6e+1Q40.0.64 0,32C0-16 80-16 80 48z" },
  ]);
  expect(svgPathData(shapeOutline(node)!.commands)).toBe(
    "M0 0 L1 -0.25 Q0.5 0.01 0 0.5 C0 -0.25 1 -0.25 1 0.75 Z",
  );
});

it.each([
  "M0,0L4",
  "M0,,0",
  "M0 0x3 5",
  "M0 0l8 9",
  "M0 0L1e400 4",
  "M0 0Z10 4",
])(
  "rejects unsupported or malformed paths without drawing a partial outline (%s)",
  async (data) => {
    const [node] = await normalize([{ ...left, data }]);
    expect(shapeOutline(node)).toBeUndefined();
  },
);

it("keeps the fallback for overlapping bounds, open strokes and incompatible compound contours", async () => {
  for (const paths of [
    [left, { ...right, data: "M20 20L60 20L60 42Z" }],
    [left, { ...right, windingRule: "NONE" }],
    [left, { ...right, data: "M46 0C-20 0-20 64 46 64Z" }],
    [
      { ...left, data: "M0 0L34 0L34 64L0 64L0 0L34 0L34 64L0 64Z" },
      { ...right, data: right.data + right.data },
    ],
    [
      { ...left, data: left.data + left.data },
      { ...right, data: right.data + right.data },
    ],
  ] as const) {
    const [node] = await normalize(paths);
    expect(shapeOutline(node)).toBeUndefined();
  }
});
