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

export function isReflected([[a, b], [c, d]]: Transform) {
  return a * d - b * c < 0;
}

/** Express a layer's canvas origin and both axes in its parent's coordinate system. */
export function relativeLayerPose(parent: Transform, child: Transform) {
  const [[a, b, x], [c, d, y]] = parent;
  const dx = child[0][2] - x;
  const dy = child[1][2] - y;
  const determinant = a * d - b * c;
  const parentReflected = determinant < 0;
  // Figma layout transforms have unit axes and are invertible.
  const axisX = (d * child[0][0] - b * child[1][0]) / determinant;
  const axisY = (a * child[1][0] - c * child[0][0]) / determinant;
  return {
    x: (d * dx - b * dy) / determinant,
    y: (a * dy - c * dx) / determinant,
    rotation: (-Math.atan2(axisY, axisX) * 180) / Math.PI,
    ...(isReflected(child) !== parentReflected && { reflected: true }),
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

/** CSS column order. A reflection reverses the second axis of a rotation. */
export function layerAxes(node: NormalizedNode) {
  const angle =
    (-((node.rotation ?? 0) + (node.cumulativeRotation ?? 0)) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [
    cos,
    sin,
    node.reflected ? sin : -sin,
    node.reflected ? -cos : cos,
  ] as const;
}

/** Absolute offsets already locate the transformed origin. A selection or a
 * flow slot instead starts at the upper left of the transformed bounds. */
export function reflectionMatrix(node: NormalizedNode) {
  const [a, b, c, d] = layerAxes(node);
  const positioned = commonIsAbsolutePosition(node);
  const x = positioned
    ? 0
    : -Math.min(0, a * node.width) - Math.min(0, c * node.height);
  const y = positioned
    ? 0
    : -Math.min(0, b * node.width) - Math.min(0, d * node.height);
  return [a, b, c, d, x, y].map((value) => Number(value.toFixed(8)));
}
