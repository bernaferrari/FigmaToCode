import type { NormalizedNode } from "../normalizedNode";
import { Size } from "types";

export const nodeSize = (node: NormalizedNode): Size => {
  const width =
    node.parent && node.layoutSizingHorizontal === "FILL"
      ? "fill"
      : node.layoutSizingHorizontal === "HUG"
        ? null
        : node.width;

  const height =
    node.parent && node.layoutSizingVertical === "FILL"
      ? "fill"
      : node.layoutSizingVertical === "HUG"
        ? null
        : node.height;

  return { width, height };
};

export function hasFixedFlexMainSize(node: NormalizedNode): boolean {
  if ("layoutPositioning" in node && node.layoutPositioning === "ABSOLUTE")
    return false;
  if (node.parent?.layoutMode === "HORIZONTAL")
    return node.layoutSizingHorizontal === "FIXED";
  return (
    node.parent?.layoutMode === "VERTICAL" &&
    node.layoutSizingVertical === "FIXED"
  );
}

// A flex item defaults to a content-based minimum on its main axis. Figma FILL
// layers may shrink below their content size unless the designer set a minimum.
export function webFlexMinimums(node: NormalizedNode) {
  const inFlow = !(
    "layoutPositioning" in node && node.layoutPositioning === "ABSOLUTE"
  );
  return {
    minWidth:
      node.minWidth ??
      (inFlow &&
      node.parent?.layoutMode === "HORIZONTAL" &&
      node.layoutSizingHorizontal === "FILL"
        ? 0
        : undefined),
    minHeight:
      node.minHeight ??
      (inFlow &&
      node.parent?.layoutMode === "VERTICAL" &&
      node.layoutSizingVertical === "FILL"
        ? 0
        : undefined),
  };
}

export function nativeNodeSize(node: NormalizedNode): Size {
  const size = nodeSize(node);
  if (node.type === "TEXT") {
    const hugWidth = node.textAutoResize === "WIDTH_AND_HEIGHT";
    const hugHeight = hugWidth || node.textAutoResize === "HEIGHT";
    return {
      width:
        hugWidth && node.layoutSizingHorizontal !== "FILL" ? null : size.width,
      height:
        hugHeight && node.layoutSizingVertical !== "FILL" ? null : size.height,
    };
  }
  // A selected grid with flexible columns takes its width from the host.
  return !node.parent &&
    node.layoutMode === "GRID" &&
    node.grid?.gridColumnSizes.some((track) => track.type === "FLEX")
    ? { ...size, width: null }
    : size;
}
