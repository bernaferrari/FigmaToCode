import type { NormalizedNode } from "../normalizedNode";
import { layerAxes, reflectionMatrix } from "./commonPosition";
import { commonStroke, lineCap } from "./commonStroke";
import { retrieveTopFill } from "./retrieveFill";
import { shapeOutline } from "./shapeOutline";
import { numberToFixedString } from "./numToAutoFixed";

// CSS rotates around the top left. Figma's render bounds are already in
// canvas axes, whereas inferred outsets are still in the layer's local axes.
export function previewBounds(node: NormalizedNode) {
  const paint = paintedOutsets(node);
  const measured = node.absoluteBoundingBox && node.absoluteRenderBounds;
  const zero = { left: 0, top: 0, right: 0, bottom: 0 };
  const local = measured ? zero : paint;
  const canvas = measured ? paint : zero;
  const degrees = -((node.rotation ?? 0) + (node.cumulativeRotation ?? 0));
  const angle = (Number(numberToFixedString(degrees)) * Math.PI) / 180;
  const [a, b, c, d, tx, ty] = node.reflected
    ? reflectionMatrix(node)
    : [
        Math.cos(angle),
        Math.sin(angle),
        -Math.sin(angle),
        Math.cos(angle),
        0,
        0,
      ];
  const width = node.width + local.left + local.right;
  const height = node.height + local.top + local.bottom;
  const x = tx - local.left * a - local.top * c;
  const y = ty - local.left * b - local.top * d;
  const minX = x + Math.min(0, width * a) + Math.min(0, height * c);
  const minY = y + Math.min(0, width * b) + Math.min(0, height * d);
  const spanX = Math.abs(width * a) + Math.abs(height * c);
  const spanY = Math.abs(width * b) + Math.abs(height * d);
  const round = (n: number) => Number(n.toFixed(6));
  return {
    left: round(canvas.left - minX),
    top: round(canvas.top - minY),
    width: Math.max(1, round(spanX + canvas.left + canvas.right)),
    height: Math.max(1, round(spanY + canvas.top + canvas.bottom)),
  };
}

export function paintedOutsets(node: NormalizedNode) {
  const bounds = node.absoluteBoundingBox;
  const paint = node.absoluteRenderBounds;
  if (bounds && paint)
    return {
      left: Math.max(0, bounds.x - paint.x),
      top: Math.max(0, bounds.y - paint.y),
      right: Math.max(0, paint.x + paint.width - bounds.x - bounds.width),
      bottom: Math.max(0, paint.y + paint.height - bounds.y - bounds.height),
    };
  return inferredPaintedOutsets(node);
}

function inferredPaintedOutsets(node: NormalizedNode) {
  const halfStroke =
    node.type === "LINE" &&
    typeof node.strokeWeight === "number" &&
    node.strokes.length
      ? node.strokeWeight / 2
      : 0;
  const cap = lineCap(node) ? halfStroke : 0;
  const outsets = {
    left: cap,
    top: halfStroke,
    right: cap,
    bottom: halfStroke,
  };
  const openVector =
    node.type === "VECTOR" &&
    retrieveTopFill(node.strokes)?.type === "SOLID" &&
    shapeOutline(node)?.strokeOnly;
  if (
    node.type !== "LINE" &&
    (openVector ||
      node.strokeAlign === "OUTSIDE" ||
      node.strokeAlign === "CENTER")
  ) {
    const stroke = commonStroke(node);
    const factor = openVector || node.strokeAlign === "CENTER" ? 0.5 : 1;
    if (stroke)
      for (const edge of ["left", "top", "right", "bottom"] as const)
        outsets[edge] = Math.max(
          outsets[edge],
          factor * ("all" in stroke ? stroke.all : stroke[edge]),
        );
  }
  if ("children" in node && !("clipsContent" in node && node.clipsContent)) {
    for (const child of node.children) {
      if (child.visible === false) continue;
      const paint = inferredPaintedOutsets(child);
      const [a, b, c, d] = layerAxes(child);
      for (const x of [-paint.left, child.width + paint.right]) {
        for (const y of [-paint.top, child.height + paint.bottom]) {
          const px = child.x + x * a + y * c;
          const py = child.y + x * b + y * d;
          outsets.left = Math.max(outsets.left, -px);
          outsets.top = Math.max(outsets.top, -py);
          outsets.right = Math.max(outsets.right, px - node.width);
          outsets.bottom = Math.max(outsets.bottom, py - node.height);
        }
      }
    }
  }
  for (const effect of node.effects) {
    if (effect.visible === false || effect.type !== "DROP_SHADOW") continue;
    const extent = Math.max(0, effect.radius + (effect.spread ?? 0));
    outsets.left = Math.max(outsets.left, extent - effect.offset.x);
    outsets.top = Math.max(outsets.top, extent - effect.offset.y);
    outsets.right = Math.max(outsets.right, extent + effect.offset.x);
    outsets.bottom = Math.max(outsets.bottom, extent + effect.offset.y);
  }
  return outsets;
}
