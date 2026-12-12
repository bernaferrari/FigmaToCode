import type { NormalizedNode } from "../normalizedNode";
import { BorderSide } from "types";
import { getCommonRadius } from "./commonRadius";

export function lineCap(node: NormalizedNode): "ROUND" | "SQUARE" | undefined {
  const value = "strokeCap" in node ? node.strokeCap : undefined;
  if (value === "ROUND" || value === "SQUARE") return value;
}

export function miterLimit(node: NormalizedNode) {
  const limit = node.strokeMiterLimit;
  return (!node.strokeJoin || node.strokeJoin === "MITER") &&
    limit !== undefined &&
    Number.isFinite(limit) &&
    limit >= 1
    ? limit
    : undefined;
}

export function hasStrokeDashes(node: NormalizedNode): boolean {
  return (
    "dashPattern" in node &&
    (node.dashPattern?.some((length) => length > 0) ?? false)
  );
}

export function unevenSquareStroke(node: NormalizedNode) {
  if (
    node.type === "ELLIPSE" ||
    node.type === "LINE" ||
    node.type === "STAR" ||
    node.type === "POLYGON" ||
    hasStrokeDashes(node)
  )
    return;
  const radius = getCommonRadius(node);
  if (!("all" in radius) || radius.all !== 0) return;
  const stroke = commonStroke(node);
  if (!stroke || "all" in stroke) return;
  const outside =
    node.strokeAlign === "OUTSIDE"
      ? 1
      : node.strokeAlign === "INSIDE"
        ? 0
        : 0.5;
  const sides = (factor: number) => ({
    left: stroke.left * factor,
    top: stroke.top * factor,
    right: stroke.right * factor,
    bottom: stroke.bottom * factor,
  });
  return { outside: sides(outside), inside: sides(1 - outside) };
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
