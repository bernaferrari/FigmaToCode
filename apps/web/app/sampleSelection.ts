import { convertSolidColor, convertToCode, generateHTMLPreview } from "backend";
import type { NormalizedNode, NormalizedTextSegment } from "backend";
import {
  clearWarnings,
  warnings,
} from "backend/src/common/commonConversionWarnings";
import type { PluginSettings } from "types";

export type SampleSelection = "card" | "icon" | "empty";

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
    dashPattern: [],
    cornerRadius: 0,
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
    ...layer(name, 24, y, 272, fontSize * 1.25),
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

function card(useColorVariables: boolean): NormalizedNode<"FRAME"> {
  const frame: NormalizedNode<"FRAME"> = {
    ...layer("Library card", 0, 0, 320, 158),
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
    itemSpacing: 9,
    itemReverseZIndex: false,
    inferredAutoLayout: null,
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

function icon(): NormalizedNode<"VECTOR"> {
  return {
    ...layer("Arrow", 0, 0, 48, 48),
    type: "VECTOR",
    fills: [solid(36, 102, 58)],
    canBeFlattened: true,
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48"><path fill="#24663a" d="M8 21h21l-8-8 5-5 16 16-16 16-5-5 8-8H8z"/></svg>',
  };
}

// The plugin's warning collector is shared. Keep reads scoped to a single
// completed render, including when the user switches frameworks rapidly.
let previous = Promise.resolve();
export function renderSample(
  selection: Exclude<SampleSelection, "empty">,
  settings: PluginSettings,
) {
  const render = previous.then(async () => {
    clearWarnings();
    const root =
      selection === "card" ? card(settings.useColorVariables) : icon();
    const nodes = [root];
    const code = await convertToCode(nodes, settings);
    const htmlPreview = await generateHTMLPreview(nodes, settings);
    const layers = "children" in root ? [root, ...root.children] : nodes;
    const colors = layers
      .flatMap((layer) => layer.fills)
      .map((fill) => convertSolidColor(fill, settings))
      .filter((entry) => entry !== null)
      .sort((a, b) => a.hex.localeCompare(b.hex));
    return { code, htmlPreview, colors, warnings: [...warnings] };
  });
  previous = render.then(
    () => {},
    () => {},
  );
  return render;
}
