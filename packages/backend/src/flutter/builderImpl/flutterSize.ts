import type { NormalizedNode } from "../../normalizedNode";
import { nativeNodeSize } from "../../common/nodeWidthHeight";
import { numberToFixedString } from "../../common/numToAutoFixed";

// Used in tests.
export const flutterSizeWH = (node: NormalizedNode): string => {
  const fSize = flutterSize(node);
  const size = fSize.width + fSize.height;
  return size;
};

export const flutterSize = (
  node: NormalizedNode,
): {
  width: string;
  height: string;
  isExpanded: boolean;
  cappedMainAxis: boolean;
  constraints: Record<string, string>;
} => {
  const size = nativeNodeSize(node);
  const parent = node.parent;
  const wraps =
    parent && "layoutWrap" in parent && parent.layoutWrap === "WRAP";
  const inRow = parent?.layoutMode === "HORIZONTAL";
  const inColumn = parent?.layoutMode === "VERTICAL";
  const isExpanded =
    !wraps &&
    ((inRow && size.width === "fill") || (inColumn && size.height === "fill"));
  const cappedMainAxis =
    isExpanded && (inRow ? node.maxWidth != null : node.maxHeight != null);
  function dimension(
    value: typeof size.width,
    mainAxis: boolean,
    measured: number,
  ) {
    if (typeof value === "number") return numberToFixedString(value);
    if (value !== "fill") return "";
    // Wrap has no flex children and gives them an unbounded cross axis.
    if (wraps) return numberToFixedString(measured);
    return mainAxis && !cappedMainAxis ? "" : "double.infinity";
  }
  const propWidth = dimension(size.width, inRow, node.width);
  const propHeight = dimension(size.height, inColumn, node.height);

  // Handle min/max constraints
  const constraints: Record<string, string> = {};

  if (node.minWidth !== undefined && node.minWidth !== null) {
    constraints.minWidth = numberToFixedString(node.minWidth);
  }

  if (node.maxWidth !== undefined && node.maxWidth !== null) {
    constraints.maxWidth = numberToFixedString(node.maxWidth);
  }

  if (node.minHeight !== undefined && node.minHeight !== null) {
    constraints.minHeight = numberToFixedString(node.minHeight);
  }

  if (node.maxHeight !== undefined && node.maxHeight !== null) {
    constraints.maxHeight = numberToFixedString(node.maxHeight);
  }

  return {
    width: propWidth,
    height: propHeight,
    isExpanded,
    cappedMainAxis,
    constraints,
  };
};
