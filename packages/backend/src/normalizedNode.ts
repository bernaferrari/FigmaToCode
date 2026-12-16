import type { Paint } from "./api_types";

export type NormalizedTextSegment = Pick<
  StyledTextSegment,
  | "characters"
  | "start"
  | "end"
  | "fontSize"
  | "fontName"
  | "fontWeight"
  | "textDecoration"
  | "textCase"
  | "lineHeight"
  | "letterSpacing"
  | "indentation"
  | "listOptions"
  | "hyperlink"
  | "textStyleId"
  | "fillStyleId"
> & {
  fills: Paint[];
  openTypeFeatures: Readonly<Record<string, boolean>>;
  uniqueId: string;
} & Partial<
    Pick<
      StyledTextSegment,
      "listSpacing" | "paragraphIndent" | "paragraphSpacing" | "textWrapStyle"
    >
  >;

// The export contains data, not Figma objects. Only consult the SDK for the
// types of scalar fields that the generators read from both representations.
type ScalarField =
  | "id"
  | "type"
  | "name"
  | "visible"
  | "width"
  | "height"
  | "x"
  | "y"
  | "rotation"
  | "opacity"
  | "blendMode"
  | "effects"
  | "absoluteBoundingBox"
  | "minWidth"
  | "maxWidth"
  | "minHeight"
  | "maxHeight"
  | "constraints"
  | "isMask"
  | "maskType"
  | "arcData"
  | "strokeCap"
  | "strokesIncludedInLayout"
  | "layoutPositioning"
  | "layoutAlign"
  | "clipsContent"
  | "layoutWrap"
  | "itemSpacing"
  | "counterAxisSpacing"
  | "counterAxisAlignContent"
  | "primaryAxisSizingMode"
  | "counterAxisSizingMode"
  | "paddingTop"
  | "paddingRight"
  | "paddingBottom"
  | "paddingLeft"
  | "strokeAlign"
  | "strokeWeight"
  | "dashPattern"
  | "cornerRadius"
  | "topLeftRadius"
  | "topRightRadius"
  | "bottomLeftRadius"
  | "bottomRightRadius"
  | "strokeTopWeight"
  | "strokeRightWeight"
  | "strokeBottomWeight"
  | "strokeLeftWeight"
  | "innerRadius"
  | "pointCount"
  | "characters"
  | "textAlignHorizontal"
  | "textAlignVertical"
  | "textAutoResize"
  | "fontName"
  | "fontSize"
  | "fontWeight"
  | "textTruncation"
  | "textDecoration"
  | "maxLines"
  | "letterSpacing"
  | "lineHeight"
  | "leadingTrim"
  | "inferredAutoLayout"
  | "isAsset"
  | "componentProperties"
  | "itemReverseZIndex"
  | "exportSettings";

type DataOf<T extends SceneNode> = {
  -readonly [K in Extract<keyof T, ScalarField>]: T[K];
} & {
  parent?: NormalizedNode;
  effects: readonly Effect[];
  blendMode?: BlendMode;
  strokeAlign?: MinimalStrokesMixin["strokeAlign"];
  strokeJoin?: StrokeJoin;
  strokeMiterLimit?: number;
  fillGeometry?: VectorPaths;
  strokeGeometry?: VectorPaths;
  layoutMode: FrameNode["layoutMode"];
  layoutGrow: number;
  layoutSizingHorizontal: FrameNode["layoutSizingHorizontal"];
  layoutSizingVertical: FrameNode["layoutSizingVertical"];
  primaryAxisAlignItems: FrameNode["primaryAxisAlignItems"];
  counterAxisAlignItems: FrameNode["counterAxisAlignItems"];
  uniqueName: string;
  fills: Paint[];
  strokes: Paint[];
  lineHeightPx?: number;
  lineHeightPercent?: number;
  grid?: Pick<
    GridLayoutMixin,
    "gridRowSizes" | "gridColumnSizes" | "gridRowGap" | "gridColumnGap"
  > &
    Partial<Pick<GridLayoutMixin, "gridAutoTracks" | "gridItemsPositioning">>;
  gridCell?: Pick<
    GridChildrenMixin,
    | "gridRowAnchorIndex"
    | "gridColumnAnchorIndex"
    | "gridRowSpan"
    | "gridColumnSpan"
    | "gridChildHorizontalAlign"
    | "gridChildVerticalAlign"
  >;
  stackingIndex?: number;
  absoluteRenderBounds?: Rect | null;
  negativeSpacingBefore?: number;
  cumulativeRotation?: number;
  /** The local y-axis is reversed before applying rotation. */
  reflected?: boolean;
  rotation?: number;
  opacity?: number;
  canBeFlattened?: boolean;
  isRelative?: boolean;
  isResponsiveVariant?: true;
  svg?: string;
  base64?: string;
  rectangleCornerRadii?: number[];
  colorVariableMappings?: Map<
    string,
    { variableName: string; variableId: string }
  >;
} & (T extends ChildrenMixin ? { children: NormalizedNode[] } : {}) &
  (T extends VectorNode ? { vectorPaths?: VectorPaths } : {}) &
  (T extends TextNode ? { styledTextSegments: NormalizedTextSegment[] } : {});

type NodeByKind = {
  [T in SceneNode as T["type"]]: DataOf<T>;
};
export type NormalizedNode<K extends keyof NodeByKind = keyof NodeByKind> =
  NodeByKind[K];
export type NormalizedFrame = NormalizedNode<
  "FRAME" | "INSTANCE" | "COMPONENT" | "COMPONENT_SET" | "SLOT"
>;

export type NormalizedAutoLayout = Omit<
  InferredAutoLayoutResult,
  "horizontalPadding" | "verticalPadding" | "strokesIncludedInLayout"
>;
