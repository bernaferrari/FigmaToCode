import { isAbsoluteChild } from "../common/autoLayoutLayers";
import { addWarning } from "../common/commonConversionWarnings";
import { PluginSettings } from "types";
import { variableToColorName } from "../tailwind/conversionTables";
import { Paint } from "../api_types";
import { relativeLayerPose } from "../common/commonPosition";
import { isLikelyIcon } from "./iconDetection";
import type { NormalizedNode } from "../normalizedNode";
import { toExportPaint } from "./pluginPaint";

type VariableNames = Map<string, Promise<string>>;
function variableName(id: string, names: VariableNames) {
  let name = names.get(id);
  if (!name) {
    name = variableToColorName(id).then((value) => value.replaceAll(",", ""));
    names.set(id, name);
  }
  return name;
}
/**
 * Maps a color hex value to its variable name using node-specific color mappings
 */
export const getVariableNameFromColor = (
  hexColor: string,
  colorMappings?: Map<string, { variableId: string; variableName: string }>,
): string | undefined => {
  if (!colorMappings) return undefined;

  const normalizedColor = hexColor.toLowerCase();
  const mapping = colorMappings.get(normalizedColor);

  if (mapping) {
    return mapping.variableName;
  }

  return undefined;
};

/**
 * Collects all color variables used in a node and its descendants
 */
const collectNodeColorVariables = async (
  node: any,
): Promise<Map<string, { variableId: string; variableName: string }>> => {
  const colorMappings = new Map<
    string,
    { variableId: string; variableName: string }
  >();

  // Helper function to add a mapping from a paint object
  const addMappingFromPaint = (paint: any) => {
    // Ensure we have a solid paint, a resolved variable name, and color data
    if (
      paint.type === "SOLID" &&
      paint.variableColorName &&
      paint.color &&
      paint.boundVariables?.color
    ) {
      // Prefer the actual variable name from the bound variable if available
      const variableName =
        paint.boundVariables.color.name || paint.variableColorName;

      if (variableName) {
        // Sanitize the variable name for CSS
        const sanitizedVarName = variableName.replace(/[^a-zA-Z0-9_-]/g, "-");

        const colorInfo = {
          variableId: paint.boundVariables.color.id,
          variableName: sanitizedVarName,
        };

        // Create hex representation of the color
        const r = Math.round(paint.color.r * 255);
        const g = Math.round(paint.color.g * 255);
        const b = Math.round(paint.color.b * 255);

        // Standard hex format (lowercase for consistent mapping)
        const hexColor =
          `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`.toLowerCase();
        colorMappings.set(hexColor, colorInfo);

        // Add common named colors that the SVG might use
        // When htmlColor() in builderImpl/htmlColor.ts converts colors to strings,
        // it returns "white" for RGB(1,1,1) and "black" for RGB(0,0,0)
        if (r === 255 && g === 255 && b === 255) {
          colorMappings.set("white", colorInfo); // Classic CSS color name
          colorMappings.set("rgb(255,255,255)", colorInfo); // RGB format
        } else if (r === 0 && g === 0 && b === 0) {
          colorMappings.set("black", colorInfo);
          colorMappings.set("rgb(0,0,0)", colorInfo);
        }
        // Add other frequently used named colors if needed
      }
    }
  };

  // Process fills
  if (node.fills && Array.isArray(node.fills)) {
    node.fills.forEach(addMappingFromPaint);
  }

  // Process strokes
  if (node.strokes && Array.isArray(node.strokes)) {
    node.strokes.forEach(addMappingFromPaint);
  }

  // Process children recursively
  if (node.children && Array.isArray(node.children)) {
    for (const child of node.children) {
      const childMappings = await collectNodeColorVariables(child);
      // Merge child mappings with this node's mappings
      childMappings.forEach((value, key) => {
        colorMappings.set(key, value);
      });
    }
  }

  return colorMappings;
};

/**
 * Process color variables in a paint style and add pre-computed variable names
 * @param paint The paint style to process (fill or stroke)
 */
export const processColorVariables = async (
  paint: Paint,
  names: VariableNames = new Map(),
) => {
  if (
    paint.type === "GRADIENT_ANGULAR" ||
    paint.type === "GRADIENT_DIAMOND" ||
    paint.type === "GRADIENT_LINEAR" ||
    paint.type === "GRADIENT_RADIAL"
  ) {
    // Filter stops with bound variables first to avoid unnecessary work
    const stopsWithVariables = paint.gradientStops.filter(
      (stop) => stop.boundVariables?.color,
    );

    // Process all gradient stops with variables in parallel
    if (stopsWithVariables.length > 0) {
      await Promise.all(
        stopsWithVariables.map(async (stop) => {
          (stop as any).variableColorName = await variableName(
            stop.boundVariables!.color!.id,
            names,
          );
        }),
      );
    }
  } else if (paint.type === "SOLID" && paint.boundVariables?.color) {
    // Pre-compute and store the variable name
    (paint as any).variableColorName = await variableName(
      paint.boundVariables.color.id,
      names,
    );
  }
};

const processEffectVariables = async (
  paint: DropShadowEffect | InnerShadowEffect,
  names: VariableNames,
) => {
  if (paint.boundVariables?.color) {
    // Pre-compute and store the variable name
    (paint as any).variableColorName = await variableName(
      paint.boundVariables.color.id,
      names,
    );
  }
};

const getColorVariables = async (
  names: VariableNames,
  node: NormalizedNode,
  settings: PluginSettings,
) => {
  // This tries to be as fast as it can, using Promise.all so it can parallelize calls.
  if (settings.useColorVariables) {
    if (node.fills && Array.isArray(node.fills)) {
      await Promise.all(
        node.fills.map((fill: Paint) => processColorVariables(fill, names)),
      );
    }
    if (node.strokes && Array.isArray(node.strokes)) {
      await Promise.all(
        node.strokes.map((stroke: Paint) =>
          processColorVariables(stroke, names),
        ),
      );
    }
    if ("effects" in node && node.effects && Array.isArray(node.effects)) {
      await Promise.all(
        node.effects
          .filter(
            (effect: Effect) =>
              effect.type === "DROP_SHADOW" || effect.type === "INNER_SHADOW",
          )
          .map((effect: DropShadowEffect | InnerShadowEffect) =>
            processEffectVariables(effect, names),
          ),
      );
    }
  }
};

type ExportedLayer = Partial<
  Pick<
    FrameNode,
    | "minWidth"
    | "minHeight"
    | "maxWidth"
    | "maxHeight"
    | "layoutAlign"
    | "layoutPositioning"
    | "blendMode"
    | "isAsset"
    | "exportSettings"
  >
> & {
  id: string;
  type: SceneNode["type"];
  name: string;
  visible?: boolean;
  children?: ExportedLayer[];
  fills?: Paint[];
  strokes?: Paint[];
  effects?: Effect[];
  style?: object;
  rotation?: number;
  absoluteBoundingBox?: Rect;
  individualStrokeWeights?: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  layoutMode?: FrameNode["layoutMode"];
  layoutGrow?: number;
  layoutSizingHorizontal?: FrameNode["layoutSizingHorizontal"];
  layoutSizingVertical?: FrameNode["layoutSizingVertical"];
  primaryAxisAlignItems?: FrameNode["primaryAxisAlignItems"];
  counterAxisAlignItems?: FrameNode["counterAxisAlignItems"];
};

interface ReadContext {
  settings: PluginSettings;
  names: Map<string, number>;
  variables: VariableNames;
}

interface ParentLayer {
  node: NormalizedNode;
  canvasTransform: Transform;
}

async function processNodePair(
  raw: ExportedLayer,
  figmaNode: SceneNode,
  context: ReadContext,
  parent?: ParentLayer,
): Promise<NormalizedNode | null> {
  if (raw.id !== figmaNode.id || raw.type !== figmaNode.type)
    throw new Error("Mismatched Figma layer export");
  if (raw.visible === false || raw.type === "SLICE") return null;
  const { settings, names, variables: variableNames } = context;
  const { children = [], ...properties } = raw;
  const rotation = (-(raw.rotation ?? 0) * 180) / Math.PI;
  const rootGroupBounds =
    raw.type === "GROUP" && !parent ? raw.absoluteBoundingBox : undefined;
  const frame = ["FRAME", "INSTANCE", "COMPONENT", "COMPONENT_SET"].includes(
    raw.type,
  );
  const isGrid = raw.layoutMode === "GRID" && "gridColumnSizes" in figmaNode;
  const type = frame && !children.length && !isGrid ? "RECTANGLE" : raw.type;
  const fixedGrid = settings.framework === "Compose" && isGrid;
  const fixedCell =
    settings.framework === "Compose" && parent?.node.grid !== undefined;
  if (fixedGrid)
    addWarning("Grid cells use their design-time positions in Compose.");
  const name = raw.name.trim();
  const count = names.get(name) ?? 0;
  names.set(name, count + 1);
  // The host's REST export supplies each kind's scalar fields. Add the
  // generator-only fields here and recursively replace its child records below.
  const jsonNode = {
    ...properties,
    ...raw.style,
    type,
    parent: parent?.node,
    uniqueName: count ? `${name}_${String(count).padStart(2, "0")}` : name,
    visible: raw.visible ?? true,
    absoluteBoundingBox: raw.absoluteBoundingBox ?? null,
    minWidth: raw.minWidth ?? null,
    minHeight: raw.minHeight ?? null,
    maxWidth: raw.maxWidth ?? null,
    maxHeight: raw.maxHeight ?? null,
    width: rootGroupBounds?.width ?? figmaNode.width,
    height: rootGroupBounds?.height ?? figmaNode.height,
    // Figma's relativeTransform skips groups. Renderers need the origin and
    // rotation relative to the immediate parent.
    ...(parent
      ? relativeLayerPose(parent.canvasTransform, figmaNode.absoluteTransform)
      : { x: 0, y: 0, rotation: rootGroupBounds ? 0 : rotation }),
    fills: (raw.fills ?? []).filter((paint) => paint.visible !== false),
    strokes: (raw.strokes ?? []).filter((paint) => paint.visible !== false),
    ...("dashPattern" in figmaNode
      ? { dashPattern: figmaNode.dashPattern }
      : {}),
    effects: raw.effects ?? [],
    layoutMode: fixedGrid ? "NONE" : (raw.layoutMode ?? "NONE"),
    ...(isGrid
      ? {
          grid: {
            gridColumnSizes: figmaNode.gridColumnSizes.map(
              ({ type, value }) => ({ type, value }),
            ),
            gridRowSizes: figmaNode.gridRowSizes.map(({ type, value }) => ({
              type,
              value,
            })),
            gridColumnGap: figmaNode.gridColumnGap,
            gridRowGap: figmaNode.gridRowGap,
          },
          ...(fixedGrid ? { inferredAutoLayout: null, isAsset: false } : {}),
        }
      : {}),
    ...(parent?.node.grid &&
    "gridRowAnchorIndex" in figmaNode &&
    raw.layoutPositioning !== "ABSOLUTE"
      ? {
          gridCell: {
            gridRowAnchorIndex: figmaNode.gridRowAnchorIndex,
            gridColumnAnchorIndex: figmaNode.gridColumnAnchorIndex,
            gridRowSpan: figmaNode.gridRowSpan,
            gridColumnSpan: figmaNode.gridColumnSpan,
            gridChildHorizontalAlign: figmaNode.gridChildHorizontalAlign,
            gridChildVerticalAlign: figmaNode.gridChildVerticalAlign,
          },
        }
      : {}),
    layoutGrow: raw.layoutGrow ?? 0,
    layoutSizingHorizontal:
      fixedCell || fixedGrid
        ? "FIXED"
        : (raw.layoutSizingHorizontal ?? "FIXED"),
    layoutSizingVertical:
      fixedCell || fixedGrid ? "FIXED" : (raw.layoutSizingVertical ?? "FIXED"),
    primaryAxisAlignItems: raw.primaryAxisAlignItems ?? "MIN",
    counterAxisAlignItems: raw.counterAxisAlignItems ?? "MIN",
    ...("children" in figmaNode && type !== "RECTANGLE"
      ? { children: [] }
      : {}),
  } as NormalizedNode;

  // Handle text-specific properties
  if (figmaNode.type === "TEXT" && jsonNode.type === "TEXT") {
    const styledTextSegments = figmaNode.getStyledTextSegments([
      "fontName",
      "fills",
      "fontSize",
      "fontWeight",
      "hyperlink",
      "indentation",
      "letterSpacing",
      "lineHeight",
      "listOptions",
      "textCase",
      "textDecoration",
      "textStyleId",
      "fillStyleId",
      "openTypeFeatures",
    ]);

    const baseName = jsonNode.uniqueName
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .toLowerCase();
    jsonNode.styledTextSegments = await Promise.all(
      styledTextSegments.map(async (segment, index) => {
        if (
          settings.useColorVariables &&
          segment.fills.some(
            (fill) =>
              fill.blendMode &&
              fill.blendMode !== "NORMAL" &&
              fill.blendMode !== "PASS_THROUGH",
          )
        ) {
          addWarning("BlendMode is not supported in Text colors");
        }
        const fills = segment.fills
          .filter((paint) => paint.visible !== false)
          .map(toExportPaint)
          .filter((fill) => fill !== undefined);
        if (settings.useColorVariables)
          await Promise.all(
            fills.map((fill) => processColorVariables(fill, variableNames)),
          );
        const suffix =
          styledTextSegments.length === 1
            ? ""
            : "_" + String(index + 1).padStart(2, "0");
        return { ...segment, fills, uniqueId: baseName + "_span" + suffix };
      }),
    );

    if (!jsonNode.textAutoResize) {
      jsonNode.textAutoResize = "NONE";
    }
  }

  jsonNode.canBeFlattened =
    settings.embedVectors &&
    !parent?.node.canBeFlattened &&
    isLikelyIcon(figmaNode);
  if (
    "individualStrokeWeights" in jsonNode &&
    jsonNode.individualStrokeWeights &&
    typeof jsonNode.individualStrokeWeights === "object"
  ) {
    if ("strokeTopWeight" in figmaNode)
      Object.assign(jsonNode, {
        strokeTopWeight: figmaNode.strokeTopWeight,
        strokeBottomWeight: figmaNode.strokeBottomWeight,
        strokeLeftWeight: figmaNode.strokeLeftWeight,
        strokeRightWeight: figmaNode.strokeRightWeight,
      });
  }

  await getColorVariables(variableNames, jsonNode, settings);

  // Some places check if paddingLeft exists. This makes sure they all exist, even if 0.
  if (
    "paddingLeft" in jsonNode ||
    ["FRAME", "INSTANCE", "COMPONENT", "COMPONENT_SET", "SLOT"].includes(
      jsonNode.type,
    )
  ) {
    if ("paddingLeft" in figmaNode)
      Object.assign(jsonNode, {
        paddingLeft: figmaNode.paddingLeft,
        paddingRight: figmaNode.paddingRight,
        paddingTop: figmaNode.paddingTop,
        paddingBottom: figmaNode.paddingBottom,
      });
  }

  const hasChildren = children.length > 0;
  if (jsonNode.layoutSizingHorizontal === "HUG" && !hasChildren && !isGrid) {
    jsonNode.layoutSizingHorizontal = "FIXED";
  }
  if (jsonNode.layoutSizingVertical === "HUG" && !hasChildren && !isGrid) {
    jsonNode.layoutSizingVertical = "FIXED";
  }

  // Process children recursively if both have children
  if (
    "children" in jsonNode &&
    jsonNode.children &&
    Array.isArray(jsonNode.children) &&
    "children" in figmaNode
  ) {
    jsonNode.children = await processChildren(
      children,
      figmaNode.children,
      context,
      {
        node: jsonNode,
        canvasTransform: rootGroupBounds
          ? [
              [1, 0, rootGroupBounds.x],
              [0, 1, rootGroupBounds.y],
            ]
          : figmaNode.absoluteTransform,
      },
    );
    const hasAbsolute = jsonNode.children.some(isAbsoluteChild);
    if (jsonNode.layoutMode === "NONE" || hasAbsolute)
      jsonNode.isRelative = true;
    const reverse =
      "itemReverseZIndex" in jsonNode && jsonNode.itemReverseZIndex;
    const ranked = jsonNode.layoutMode !== "NONE" && (hasAbsolute || reverse);
    const overlap =
      (jsonNode.layoutMode === "HORIZONTAL" ||
        jsonNode.layoutMode === "VERTICAL") &&
      "itemSpacing" in jsonNode &&
      jsonNode.itemSpacing < 0 &&
      jsonNode.layoutWrap !== "WRAP" &&
      !jsonNode.primaryAxisAlignItems?.startsWith("SPACE_")
        ? jsonNode.itemSpacing
        : 0;
    if (ranked || overlap) {
      let hasFlowSibling = false;
      const siblings = jsonNode.children;
      siblings.forEach((child, index) => {
        if (ranked)
          child.stackingIndex = reverse ? siblings.length - 1 - index : index;
        if (overlap && !isAbsoluteChild(child)) {
          if (hasFlowSibling) child.negativeSpacingBefore = overlap;
          hasFlowSibling = true;
        }
      });
    }
  }

  // Collect color variables for SVG nodes after all processing is done
  if (jsonNode.canBeFlattened && settings.useColorVariables) {
    jsonNode.colorVariableMappings = await collectNodeColorVariables(jsonNode);
  }
  return jsonNode;
}

async function processChildren(
  children: ExportedLayer[],
  liveChildren: readonly SceneNode[],
  context: ReadContext,
  parent: ParentLayer,
) {
  const byId = new Map(liveChildren.map((child) => [child.id, child]));
  const result: NormalizedNode[] = [];
  for (const child of children) {
    const live = byId.get(child.id);
    if (!live) continue;
    const converted = await processNodePair(child, live, context, parent);
    if (converted) result.push(converted);
  }
  return result;
}

export async function nodesToJSON(
  nodes: readonly SceneNode[],
  settings: PluginSettings,
): Promise<NormalizedNode[]> {
  const context: ReadContext = {
    settings,
    names: new Map(),
    variables: new Map(),
  };
  const exports = await Promise.all(
    nodes.map((node) => node.exportAsync({ format: "JSON_REST_V1" })),
  );
  const result: NormalizedNode[] = [];
  for (const [index, exported] of exports.entries()) {
    if (
      !("document" in exported) ||
      !exported.document ||
      typeof exported.document !== "object" ||
      !("name" in exported.document) ||
      typeof exported.document.name !== "string"
    ) {
      throw new Error(`Invalid REST export for layer ${nodes[index].id}`);
    }
    const converted = await processNodePair(
      exported.document as ExportedLayer,
      nodes[index],
      context,
    );
    if (converted) result.push(converted);
  }
  return result;
}
