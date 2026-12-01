import type { Paint as ExportPaint } from "../api_types";

// Styled text and selection colors come from the Plugin API. Its gradient
// transform maps local coordinates to gradient space; REST exposes the inverse
// mapping evaluated at the three canonical gradient handles.
export function toExportPaint(paint: Paint): ExportPaint | undefined {
  const blendMode = paint.blendMode ?? "NORMAL";
  switch (paint.type) {
    case "SOLID":
      return { ...paint, blendMode, color: { ...paint.color, a: 1 } };
    case "IMAGE":
      return {
        type: "IMAGE",
        blendMode,
        opacity: paint.opacity,
        visible: paint.visible,
        scaleMode: paint.scaleMode === "CROP" ? "STRETCH" : paint.scaleMode,
        imageRef: paint.imageHash ?? "",
      };
    case "GRADIENT_LINEAR":
    case "GRADIENT_RADIAL":
    case "GRADIENT_ANGULAR":
    case "GRADIENT_DIAMOND": {
      const [[a, b, x], [c, d, y]] = paint.gradientTransform;
      const determinant = a * d - b * c;
      if (!determinant) return undefined;
      const handle = (u: number, v: number) => ({
        x: (d * (u - x) - b * (v - y)) / determinant,
        y: (a * (v - y) - c * (u - x)) / determinant,
      });
      return {
        ...paint,
        blendMode,
        gradientStops: paint.gradientStops.map((stop) => ({ ...stop })),
        gradientHandlePositions: [handle(0, 0.5), handle(1, 0.5), handle(0, 1)],
      };
    }
    default:
      return undefined;
  }
}
