import type { NormalizedNode } from "../normalizedNode";
import { HTMLSettings, TailwindSettings } from "types";

export const getCommonPositionValue = (
  node: NormalizedNode,
  settings?: HTMLSettings | TailwindSettings,
): { x: number; y: number } => {
  if (
    settings?.embedVectors &&
    node.svg &&
    node.absoluteBoundingBox &&
    node.parent?.absoluteBoundingBox
  ) {
    return {
      x: node.absoluteBoundingBox.x - node.parent.absoluteBoundingBox.x,
      y: node.absoluteBoundingBox.y - node.parent.absoluteBoundingBox.y,
    };
  }
  return { x: node.x, y: node.y };
};

/** Express a layer's canvas origin and x-axis in its parent's coordinate system. */
export function relativeLayerPose(parent: Transform, child: Transform) {
  const [[a, b, x], [c, d, y]] = parent;
  const dx = child[0][2] - x;
  const dy = child[1][2] - y;
  const determinant = a * d - b * c;
  // Figma layout transforms have unit axes and are invertible.
  const axisX = (d * child[0][0] - b * child[1][0]) / determinant;
  const axisY = (a * child[1][0] - c * child[0][0]) / determinant;
  return {
    x: (d * dx - b * dy) / determinant,
    y: (a * dy - c * dx) / determinant,
    rotation: (-Math.atan2(axisY, axisX) * 180) / Math.PI,
  };
}

export const commonIsAbsolutePosition = (node: NormalizedNode) => {
  // Positioning relative to an unselected parent has no meaning in the export.
  if (!node.parent) return false;
  return (
    node.parent.layoutMode === "NONE" ||
    ("layoutPositioning" in node && node.layoutPositioning === "ABSOLUTE")
  );
};
