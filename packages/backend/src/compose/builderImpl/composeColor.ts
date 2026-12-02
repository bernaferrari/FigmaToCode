import type { Paint } from "../../api_types";
import { rgbTo8hex } from "../../common/color";
import { numberToFixedString } from "../../common/numToAutoFixed";

function colorLiteral(color: RGB, opacity: number): string {
  return `Color(0x${rgbTo8hex(color, opacity).toUpperCase()})`;
}

export function composePaint(fill: Paint): string | null {
  const opacity = fill.opacity ?? 1;
  if (fill.type === "SOLID") return colorLiteral(fill.color, opacity);
  if (fill.type !== "GRADIENT_LINEAR" && fill.type !== "GRADIENT_RADIAL") {
    return null;
  }

  const stops = fill.gradientStops.map((stop) => {
    const color = colorLiteral(stop.color, opacity * stop.color.a);
    return `${numberToFixedString(stop.position)}f to ${color}`;
  });
  const gradient =
    fill.type === "GRADIENT_LINEAR" ? "linearGradient" : "radialGradient";
  return `Brush.${gradient}(${stops.join(", ")})`;
}
