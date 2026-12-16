import type { GradientPaint } from "../api_types";

export type GradientSize = { width: number; height: number };

// The third handle lies on the start color's line. Project the end onto
// its normal in pixels, so a shear along that line cannot change the paint.
export function linearGradientAxis(fill: GradientPaint, size?: GradientSize) {
  const [start, end, cross] = fill.gradientHandlePositions;
  if (!cross) return { start, end };

  const width = size?.width || 1;
  const height = size?.height || 1;
  const dx = (end.x - start.x) * width;
  const dy = (end.y - start.y) * height;
  const nx = (cross.y - start.y) * height;
  const ny = (start.x - cross.x) * width;
  const dot = dx * nx + dy * ny;
  // Collinear or coincident handles do not define an invertible transform.
  if (!dot) return { start, end };
  const scale = dot / (nx * nx + ny * ny);
  return {
    start,
    end: {
      x: start.x + (nx * scale) / width,
      y: start.y + (ny * scale) / height,
    },
  };
}
