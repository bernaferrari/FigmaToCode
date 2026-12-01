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
