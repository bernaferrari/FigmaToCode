import {
  collectLayerSolidColors,
  generateHTMLPreview,
  renderSelection,
} from "backend";
import type { NormalizedNode, NormalizedTextSegment } from "backend";
import type { PluginSettings } from "types";

export type SampleSelection = "poster" | "card" | "grid" | "icon" | "empty";

const solid = (r: number, g: number, b: number) => ({
  type: "SOLID" as const,
  blendMode: "NORMAL" as const,
  color: { r: r / 255, g: g / 255, b: b / 255, a: 1 },
});

function layer(
  name: string,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return {
    id: name,
    name,
    uniqueName: name,
    x,
    y,
    width,
    height,
    visible: true,
    rotation: 0,
    opacity: 1,
    blendMode: "NORMAL",
    effects: [],
    strokes: [] as NormalizedNode["strokes"],
    fills: [] as NormalizedNode["fills"],
    exportSettings: [],
    layoutMode: "NONE",
    layoutGrow: 0,
    layoutSizingHorizontal: "FIXED",
    layoutSizingVertical: "FIXED",
    primaryAxisAlignItems: "MIN",
    counterAxisAlignItems: "MIN",
    layoutAlign: "INHERIT",
    layoutPositioning: "AUTO",
    absoluteBoundingBox: { x, y, width, height },
    minWidth: null,
    maxWidth: null,
    minHeight: null,
    maxHeight: null,
    constraints: { horizontal: "MIN", vertical: "MIN" },
    strokeAlign: "INSIDE",
    strokeWeight: 0,
    strokeCap: "NONE",
    dashPattern: [],
    cornerRadius: 0,
    isMask: false,
    maskType: "ALPHA",
    isAsset: false,
  } as const;
}

function caption(
  name: string,
  characters: string,
  y: number,
  fontSize: number,
  weight: number,
  color: ReturnType<typeof solid>,
  x = 24,
  width = 272,
): NormalizedNode<"TEXT"> {
  const segment: NormalizedTextSegment = {
    characters,
    start: 0,
    end: characters.length,
    uniqueId: name + "_span",
    fontName: { family: "Arial", style: weight >= 600 ? "Bold" : "Regular" },
    fontSize,
    fontWeight: weight,
    fills: [color],
    textDecoration: "NONE",
    textCase: "ORIGINAL",
    lineHeight: { unit: "AUTO" },
    letterSpacing: { unit: "PIXELS", value: 0 },
    indentation: 0,
    openTypeFeatures: {},
    listOptions: { type: "NONE" },
    hyperlink: null,
    textStyleId: "",
    fillStyleId: "",
  };
  return {
    ...layer(name, x, y, width, fontSize * 1.25),
    ...segment,
    type: "TEXT",
    styledTextSegments: [segment],
    textAlignHorizontal: "LEFT",
    textAlignVertical: "TOP",
    textAutoResize: "HEIGHT",
    textTruncation: "DISABLED",
    leadingTrim: "NONE",
    maxLines: null,
  };
}

function sampleFrame(name: string): NormalizedNode<"FRAME"> {
  return {
    ...layer(name, 0, 0, 320, 158),
    type: "FRAME",
    layoutMode: "VERTICAL",
    layoutWrap: "NO_WRAP",
    clipsContent: true,
    counterAxisAlignContent: "AUTO",
    counterAxisSpacing: 0,
    primaryAxisSizingMode: "FIXED",
    counterAxisSizingMode: "FIXED",
    paddingTop: 24,
    paddingBottom: 24,
    paddingLeft: 24,
    paddingRight: 24,
    cornerRadius: 18,
    topLeftRadius: 18,
    topRightRadius: 18,
    bottomLeftRadius: 18,
    bottomRightRadius: 18,
    strokeTopWeight: 0,
    strokeRightWeight: 0,
    strokeBottomWeight: 0,
    strokeLeftWeight: 0,
    strokesIncludedInLayout: false,
    itemSpacing: 9,
    itemReverseZIndex: false,
    inferredAutoLayout: null,
    children: [],
  };
}
function card(useColorVariables: boolean): NormalizedNode<"FRAME"> {
  const frame: NormalizedNode<"FRAME"> = {
    ...sampleFrame("Library card"),
    fills: [
      Object.assign(
        solid(226, 245, 228),
        useColorVariables ? { variableColorName: "library-surface" } : {},
      ),
    ],
    children: [
      caption("Collection", "DESIGN LIBRARY", 24, 12, 700, solid(36, 102, 58)),
      caption("Title", "Interface patterns", 48, 30, 700, solid(21, 42, 27)),
      caption(
        "Details",
        "24 components · Updated today",
        95,
        16,
        400,
        solid(56, 83, 64),
      ),
    ],
  };
  for (const child of frame.children) child.parent = frame;
  return frame;
}

const rectangle = {
  type: "RECTANGLE",
  topLeftRadius: 0,
  topRightRadius: 0,
  bottomLeftRadius: 0,
  bottomRightRadius: 0,
  strokeTopWeight: 0,
  strokeRightWeight: 0,
  strokeBottomWeight: 0,
  strokeLeftWeight: 0,
} as const;

function poster(): NormalizedNode<"FRAME"> {
  const ink = solid(27, 26, 23);
  const frame: NormalizedNode<"FRAME"> = {
    ...sampleFrame("Print shop"),
    layoutMode: "NONE",
    isRelative: true,
    fills: [solid(255, 232, 166)],
    paddingLeft: 0,
    paddingRight: 0,
    paddingTop: 0,
    paddingBottom: 0,
  };
  const label = (
    name: string,
    text: string,
    y: number,
    size: number,
    weight: number,
  ) => ({
    ...caption(name, text, y, size, weight, ink, 145, 168),
    parent: frame,
  });
  const arcData = {
    startingAngle: 0,
    endingAngle: Math.PI * 2,
    innerRadius: 0,
  };
  frame.children = [
    {
      ...rectangle,
      ...layer("Artwork", 0, 0, 128, 158),
      type: "RECTANGLE",
      fills: [solid(255, 91, 50)],
      parent: frame,
    },
    ...Array.from({ length: 8 }, (_, i): NormalizedNode<"ELLIPSE"> => {
      const angle = (i * Math.PI) / 4;
      return {
        ...layer(
          "Petal " + i,
          44 + 33 * Math.cos(angle),
          59 + 33 * Math.sin(angle),
          40,
          40,
        ),
        type: "ELLIPSE",
        arcData,
        fills: [solid(255, 247, 222)],
        parent: frame,
      };
    }),
    {
      ...layer("Center", 42, 57, 44, 44),
      type: "ELLIPSE",
      arcData,
      fills: [ink],
      parent: frame,
    },
    label("Category", "ART PRINT   /   01", 28, 12, 700),
    label("Title", "Bloom", 54, 38, 700),
    label("Size", "A3  ·  Risograph", 108, 16, 400),
  ];
  return frame;
}

function icon(): NormalizedNode<"VECTOR"> {
  const path =
    "M 8 21 L 29 21 L 21 13 L 26 8 L 42 24 L 26 40 L 21 35 L 29 27 L 8 27 Z";
  return {
    ...layer("Arrow", 0, 0, 48, 48),
    type: "VECTOR",
    fills: [solid(36, 102, 58)],
    canBeFlattened: true,
    vectorPaths: [{ windingRule: "NONZERO", data: path }],
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48"><path fill="#24663a" d="${path}"/></svg>`,
  };
}

function gridSample(): NormalizedNode<"FRAME"> {
  const frame = card(false);
  frame.layoutMode = "GRID";
  frame.grid = {
    gridColumnSizes: [
      { type: "FLEX", value: 1 },
      { type: "FLEX", value: 1 },
    ],
    gridRowSizes: [{ type: "FIXED", value: 110 }],
    gridColumnGap: 12,
    gridRowGap: 0,
  };
  frame.children = [0, 1].map((index): NormalizedNode<"RECTANGLE"> => ({
    ...layer("Tile " + (index + 1), 24 + index * 142, 24, 130, 110),
    ...rectangle,
    fills: [index ? solid(94, 151, 109) : solid(49, 105, 65)],
    layoutSizingHorizontal: "FILL",
    gridCell: {
      gridColumnAnchorIndex: index,
      gridRowAnchorIndex: 0,
      gridColumnSpan: 1,
      gridRowSpan: 1,
      gridChildHorizontalAlign: "MIN",
      gridChildVerticalAlign: "MIN",
    },
    parent: frame,
  }));
  frame.children.push({
    ...layer("Badge", 255, 15, 35, 22),
    ...rectangle,
    layoutPositioning: "ABSOLUTE",
    fills: [solid(255, 213, 128)],
    parent: frame,
  });
  frame.isRelative = true;
  return frame;
}

export async function renderSample(
  selection: Exclude<SampleSelection, "empty">,
  settings: PluginSettings,
) {
  const root =
    selection === "poster"
      ? poster()
      : selection === "card"
        ? card(settings.useColorVariables)
        : selection === "grid"
          ? gridSample()
          : icon();
  const nodes = [root];
  const { code, files, diagnostics } = await renderSelection(nodes, settings);
  const htmlPreview = await generateHTMLPreview(nodes, settings, (message) =>
    diagnostics.push(message),
  );
  const colors = collectLayerSolidColors(nodes, settings);
  return {
    code,
    files,
    htmlPreview,
    colors,
    warnings: [...new Set(diagnostics)],
  };
}
