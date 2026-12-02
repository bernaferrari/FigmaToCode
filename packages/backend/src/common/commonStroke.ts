import type { NormalizedNode } from "../normalizedNode";
import { BorderSide } from "types";

export function hasStrokeDashes(node: NormalizedNode): boolean {
  return (
    "dashPattern" in node &&
    (node.dashPattern?.some((length) => length > 0) ?? false)
  );
}

export const commonStroke = (
  node: NormalizedNode,
  divideBy: number = 1,
): BorderSide | null => {
  if (!("strokes" in node) || !node.strokes || node.strokes.length === 0) {
    return null;
  }

  if ("strokeTopWeight" in node) {
    if (
      node.strokeTopWeight === node.strokeBottomWeight &&
      node.strokeTopWeight === node.strokeLeftWeight &&
      node.strokeTopWeight === node.strokeRightWeight
    ) {
      return { all: node.strokeTopWeight / divideBy };
    }

    return {
      left: node.strokeLeftWeight / divideBy,
      top: node.strokeTopWeight / divideBy,
      right: node.strokeRightWeight / divideBy,
      bottom: node.strokeBottomWeight / divideBy,
    };
  } else if (
    "strokeWeight" in node &&
    typeof node.strokeWeight === "number" &&
    node.strokeWeight !== 0
  ) {
    return { all: node.strokeWeight / divideBy };
  }

  return null;
};
