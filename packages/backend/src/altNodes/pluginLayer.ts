import type { LayoutConstraint, Paint } from "../api_types";
import { isReflected, relativeLayerPose } from "../common/commonPosition";
import type { NormalizedNode } from "../normalizedNode";

export type ExportedLayer = Partial<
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
  type: SceneNode["type"] | "REGULAR_POLYGON";
  name: string;
  visible?: boolean;
  children?: ExportedLayer[];
  fills?: Paint[];
  strokes?: Paint[];
  effects?: Effect[];
  constraints?: LayoutConstraint | Constraints;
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

export interface ParentLayer {
  node: NormalizedNode;
  canvasTransform: Transform;
}

function normalizeConstraint(
  mode: LayoutConstraint[keyof LayoutConstraint] | ConstraintType,
): ConstraintType {
  switch (mode) {
    case "RIGHT":
    case "BOTTOM":
    case "MAX":
      return "MAX";
    case "LEFT_RIGHT":
    case "TOP_BOTTOM":
    case "STRETCH":
      return "STRETCH";
    case "CENTER":
    case "SCALE":
      return mode;
    default:
      return "MIN";
  }
}

export function normalizeLayer(
  raw: ExportedLayer,
  figmaNode: SceneNode,
  names: Map<string, number>,
  parent?: ParentLayer,
) {
  const { children, constraints: restConstraints, ...properties } = raw;
  const constraints =
    "constraints" in figmaNode
      ? (figmaNode.constraints ?? restConstraints)
      : restConstraints;
  const rotation = (-(raw.rotation ?? 0) * 180) / Math.PI;
  const rootGroupBounds =
    raw.type === "GROUP" && !parent ? raw.absoluteBoundingBox : undefined;
  const rootTransform =
    !parent && !rootGroupBounds
      ? (figmaNode.relativeTransform ?? figmaNode.absoluteTransform)
      : undefined;
  // Empty instances still carry component properties and can be Twig tags.
  const frame = ["FRAME", "COMPONENT", "COMPONENT_SET"].includes(raw.type);
  const isGrid = raw.layoutMode === "GRID" && "gridColumnSizes" in figmaNode;
  const type = frame && !children?.length && !isGrid ? "RECTANGLE" : raw.type;
  const name = raw.name.trim();
  const count = names.get(name) ?? 0;
  names.set(name, count + 1);
  // The host's REST export supplies each kind's scalar fields. Add the
  // generator-only fields here and recursively replace its child records below.
  const jsonNode = {
    // REST can omit individual zero edges. All layout builders expect the four together.
    ...(raw.layoutMode &&
      raw.layoutMode !== "NONE" && {
        paddingLeft: 0,
        paddingRight: 0,
        paddingTop: 0,
        paddingBottom: 0,
      }),
    ...properties,
    ...raw.style,
    ...(constraints && {
      constraints: {
        horizontal: normalizeConstraint(constraints.horizontal),
        vertical: normalizeConstraint(constraints.vertical),
      },
    }),
    type,
    parent: parent?.node,
    uniqueName: count ? `${name}_${String(count).padStart(2, "0")}` : name,
    visible: raw.visible ?? true,
    absoluteBoundingBox: raw.absoluteBoundingBox ?? null,
    ...("absoluteRenderBounds" in figmaNode && {
      absoluteRenderBounds: figmaNode.absoluteRenderBounds,
    }),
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
      : rootTransform && isReflected(rootTransform)
        ? {
            x: 0,
            y: 0,
            reflected: true,
            rotation:
              (-Math.atan2(rootTransform[1][0], rootTransform[0][0]) * 180) /
              Math.PI,
          }
        : { x: 0, y: 0, rotation: rootGroupBounds ? 0 : rotation }),
    fills: (raw.fills ?? []).filter((paint) => paint.visible !== false),
    strokes: (raw.strokes ?? []).filter((paint) => paint.visible !== false),
    ...("dashPattern" in figmaNode
      ? { dashPattern: figmaNode.dashPattern }
      : {}),
    ...("strokeCap" in figmaNode &&
      typeof figmaNode.strokeCap === "string" && {
        strokeCap: figmaNode.strokeCap,
      }),
    // Mixed endpoints and arrowheads cannot be expressed by SVG stroke-linecap.
    ...(figmaNode.type === "LINE" &&
      figmaNode.strokeCap &&
      !["NONE", "ROUND", "SQUARE"].includes(String(figmaNode.strokeCap)) && {
        strokeGeometry: figmaNode.strokeGeometry,
      }),
    ...("strokeJoin" in figmaNode &&
      typeof figmaNode.strokeJoin === "string" && {
        strokeJoin: figmaNode.strokeJoin,
      }),
    ...("strokeMiterLimit" in figmaNode && {
      strokeMiterLimit: figmaNode.strokeMiterLimit,
    }),
    ...((figmaNode.type === "BOOLEAN_OPERATION" ||
      ((figmaNode.type === "STAR" || figmaNode.type === "POLYGON") &&
        typeof figmaNode.cornerRadius === "number" &&
        figmaNode.cornerRadius > 0)) && {
      fillGeometry: figmaNode.fillGeometry,
    }),
    ...("isMask" in figmaNode && {
      isMask: figmaNode.isMask,
      maskType: figmaNode.maskType,
    }),
    ...(figmaNode.type === "ELLIPSE" &&
      figmaNode.arcData && { arcData: figmaNode.arcData }),
    ...(figmaNode.type === "VECTOR" && { vectorPaths: figmaNode.vectorPaths }),
    ...(figmaNode.type === "STAR" && { innerRadius: figmaNode.innerRadius }),
    ...((figmaNode.type === "POLYGON" || figmaNode.type === "STAR") && {
      pointCount: figmaNode.pointCount,
    }),
    ...("strokesIncludedInLayout" in figmaNode && {
      strokesIncludedInLayout: figmaNode.strokesIncludedInLayout,
    }),
    effects: raw.effects ?? [],
    layoutMode: raw.layoutMode ?? "NONE",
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
            gridAutoTracks: figmaNode.gridAutoTracks,
            gridItemsPositioning: figmaNode.gridItemsPositioning,
          },
        }
      : {}),
    ...(parent?.node.grid &&
    "gridRowAnchorIndex" in figmaNode &&
    raw.layoutPositioning !== "ABSOLUTE" &&
    figmaNode.layoutPositioning !== "ABSOLUTE"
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
    layoutSizingHorizontal: raw.layoutSizingHorizontal ?? "FIXED",
    layoutSizingVertical: raw.layoutSizingVertical ?? "FIXED",
    primaryAxisAlignItems: raw.primaryAxisAlignItems ?? "MIN",
    counterAxisAlignItems: raw.counterAxisAlignItems ?? "MIN",
    ...("children" in figmaNode && type !== "RECTANGLE"
      ? { children: [] }
      : {}),
  } as NormalizedNode;

  const weights = raw.individualStrokeWeights;
  if (weights) {
    Object.assign(jsonNode, {
      strokeTopWeight: weights.top,
      strokeBottomWeight: weights.bottom,
      strokeLeftWeight: weights.left,
      strokeRightWeight: weights.right,
    });
  }

  const canvasTransform: Transform = rootGroupBounds
    ? [
        [1, 0, rootGroupBounds.x],
        [0, 1, rootGroupBounds.y],
      ]
    : figmaNode.absoluteTransform;
  return { node: jsonNode, canvasTransform };
}
