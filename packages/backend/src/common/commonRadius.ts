import type { NormalizedNode } from "../normalizedNode";
import { CornerRadius } from "types";

export const getCommonRadius = (node: NormalizedNode): CornerRadius => {
  if (node.rectangleCornerRadii?.length === 4) {
    const [topLeft, topRight, bottomRight, bottomLeft] =
      node.rectangleCornerRadii;
    if (
      topLeft === topRight &&
      topLeft === bottomRight &&
      topLeft === bottomLeft
    ) {
      return { all: topLeft };
    }

    return {
      topLeft,
      topRight,
      bottomRight,
      bottomLeft,
    };
  }

  if (
    "cornerRadius" in node &&
    typeof node.cornerRadius === "number" &&
    node.cornerRadius
  ) {
    return { all: node.cornerRadius };
  }

  if ("topLeftRadius" in node) {
    if (
      node.topLeftRadius === node.topRightRadius &&
      node.topLeftRadius === node.bottomRightRadius &&
      node.topLeftRadius === node.bottomLeftRadius
    ) {
      return { all: node.topLeftRadius };
    }

    return {
      topLeft: node.topLeftRadius,
      topRight: node.topRightRadius,
      bottomRight: node.bottomRightRadius,
      bottomLeft: node.bottomLeftRadius,
    };
  }

  return { all: 0 };
};
