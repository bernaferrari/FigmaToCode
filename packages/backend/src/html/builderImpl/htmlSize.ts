import { commonIsAbsolutePosition } from "../../common/commonPosition";
import type { NormalizedNode } from "../../normalizedNode";
import {
  hasFixedFlexMainSize,
  nodeSize,
  webFlexMinimums,
} from "../../common/nodeWidthHeight";
import { formatWithJSX } from "../../common/parseJSX";
import { webAbsoluteLayout } from "../../common/webAbsoluteLayout";

export const htmlSizePartial = (
  node: NormalizedNode,
  isJsx: boolean,
  preview: boolean,
): { width: string; height: string; constraints: string[] } => {
  const size = nodeSize(node);
  const previewRoot = preview && node.parent === undefined;
  if (previewRoot && node.type !== "TEXT") {
    return {
      width: formatWithJSX("width", isJsx, "100%"),
      height: formatWithJSX("height", isJsx, "100%"),
      constraints: [],
    };
  }

  const nodeParent = node.parent;
  const fillsContainingBlock =
    node.isResponsiveVariant ||
    nodeParent?.layoutMode === "GRID" ||
    commonIsAbsolutePosition(node);

  let w = "";
  if (typeof size.width === "number") {
    w = formatWithJSX("width", isJsx, previewRoot ? "100%" : size.width);
  } else if (size.width === null && node.type === "TEXT") {
    w = formatWithJSX("width", isJsx, "max-content");
  } else if (size.width === "fill" && fillsContainingBlock) {
    w = formatWithJSX("width", isJsx, "100%");
  } else if (size.width === "fill") {
    if (
      nodeParent &&
      "layoutMode" in nodeParent &&
      nodeParent.layoutMode === "HORIZONTAL"
    ) {
      w = formatWithJSX("flex", isJsx, "1 1 0");
    } else {
      if (node.maxWidth) {
        w = formatWithJSX("width", isJsx, "100%");
      } else {
        w = formatWithJSX("align-self", isJsx, "stretch");
      }
    }
  }

  let h = "";
  if (typeof size.height === "number") {
    h = formatWithJSX("height", isJsx, previewRoot ? "100%" : size.height);
  } else if (size.height === "fill" && fillsContainingBlock) {
    h = formatWithJSX("height", isJsx, "100%");
  } else if (size.height === "fill") {
    if (
      nodeParent &&
      "layoutMode" in nodeParent &&
      nodeParent.layoutMode === "VERTICAL"
    ) {
      h = formatWithJSX("flex", isJsx, "1 1 0");
    } else {
      if (node.maxHeight) {
        h = formatWithJSX("height", isJsx, "100%");
      } else {
        h = formatWithJSX("align-self", isJsx, "stretch");
      }
    }
  }

  // Handle min/max width/height constraints
  const constraints = [];
  const { minWidth, minHeight } = webFlexMinimums(node);
  if (hasFixedFlexMainSize(node))
    constraints.push(formatWithJSX("flex-shrink", isJsx, "0"));

  if (node.maxWidth !== undefined && node.maxWidth !== null) {
    constraints.push(formatWithJSX("max-width", isJsx, node.maxWidth));
  }

  if (minWidth !== undefined) {
    constraints.push(formatWithJSX("min-width", isJsx, minWidth));
  }

  if (node.maxHeight !== undefined && node.maxHeight !== null) {
    constraints.push(formatWithJSX("max-height", isJsx, node.maxHeight));
  }

  if (minHeight !== undefined) {
    constraints.push(formatWithJSX("min-height", isJsx, minHeight));
  }

  const absolute = webAbsoluteLayout(node);
  if (absolute?.width) w = formatWithJSX("width", isJsx, absolute.width);
  if (absolute?.height) h = formatWithJSX("height", isJsx, absolute.height);

  // Return constraints separately instead of appending to width/height
  return {
    width: w,
    height: h,
    constraints: constraints,
  };
};
