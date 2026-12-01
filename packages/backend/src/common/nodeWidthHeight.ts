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

export function nativeNodeSize(node: NormalizedNode): Size {
  const size = nodeSize(node);
  // A selected grid with flexible columns takes its width from the host.
  return !node.parent &&
    node.layoutMode === "GRID" &&
    node.grid?.gridColumnSizes.some((track) => track.type === "FLEX")
    ? { ...size, width: null }
    : size;
}
