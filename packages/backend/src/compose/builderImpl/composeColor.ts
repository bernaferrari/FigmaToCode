import type { Paint } from "../../api_types";
import { rgbTo8hex } from "../../common/color";

function colorLiteral(color: RGB, opacity: number): string {
  return `Color(0x${rgbTo8hex(color, opacity).toUpperCase()})`;
}

const point = ({ x, y }: Vector) =>
  `Offset(size.width * ${x}f, size.height * ${y}f)`;

export function composePaint(fill: Paint): string | null {
  const opacity = fill.opacity ?? 1;
  if (fill.type === "SOLID") return colorLiteral(fill.color, opacity);
  if (fill.type !== "GRADIENT_LINEAR" && fill.type !== "GRADIENT_RADIAL") {
    return null;
  }

  const [start, end, cross] = fill.gradientHandlePositions;
  const colors = fill.gradientStops.map((stop) =>
    colorLiteral(stop.color, opacity * stop.color.a),
  );
  const stops = fill.gradientStops.map((stop) => `${stop.position}f`);
  if (fill.type === "GRADIENT_LINEAR") {
    return shaderBrush("LinearGradientShader", [
      `from = ${point(start)}`,
      `to = ${point(end)}`,
      `colors = listOf(${colors.join(", ")})`,
      `colorStops = listOf(${stops.join(", ")})`,
    ]);
  }

  // Compose's native radial shader is circular. Use the larger axis in pixels.
  const center = point(start);
  const radius = [end, cross]
    .map((handle) => `(${point(handle)} - center).getDistance()`)
    .join(", ");
  return shaderBrush(
    "RadialGradientShader",
    [
      "center = center",
      `radius = maxOf(${radius}).coerceAtLeast(0.01f)`,
      `colors = listOf(${colors.join(", ")})`,
      `colorStops = listOf(${stops.join(", ")})`,
    ],
    `    val center = ${center}\n`,
  );
}

// The brush also works for borders and receives their actual drawing size.
function shaderBrush(shader: string, args: string[], setup = "") {
  return `object : androidx.compose.ui.graphics.ShaderBrush() {
  override fun createShader(size: androidx.compose.ui.geometry.Size): androidx.compose.ui.graphics.Shader {
${setup}    return androidx.compose.ui.graphics.${shader}(
      ${args.join(",\n      ")}
    )
  }
}`;
}
