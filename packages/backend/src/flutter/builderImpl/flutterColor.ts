import {
  linearGradientAxis,
  type GradientSize,
} from "../../common/linearGradient";
import type { ImagePlaceholderMode } from "types";
import type { NormalizedNode } from "../../normalizedNode";
import { rgbTo8hex } from "../../common/color";
import {
  generateWidgetCode,
  numberToFixedString,
} from "../../common/numToAutoFixed";
import { retrieveTopFill } from "../../common/retrieveFill";
import { getPlaceholderImage } from "../../common/images";
import { GradientPaint, ImagePaint, Paint } from "../../api_types";

/**
 * Retrieve the SOLID color for Flutter when existent, otherwise ""
 * @param node NormalizedNode containing the property to examine
 * @param propertyPath Property path to extract fills from (e.g., 'fills', 'strokes') or direct fills array
 */
export const flutterColorFromFills = (
  node: NormalizedNode,
  propertyPath: string,
): string => {
  let fills: ReadonlyArray<Paint> = node[
    propertyPath as keyof NormalizedNode
  ] as ReadonlyArray<Paint>;
  return flutterColorFromDirectFills(fills);
};

/**
 * Retrieve the SOLID color for Flutter directly from fills when existent, otherwise ""
 * @param fills The fills array to process
 */
export const flutterColorFromDirectFills = (
  fills: ReadonlyArray<Paint>,
): string => {
  const fill = retrieveTopFill(fills);

  if (fill && fill.type === "SOLID") {
    return flutterColor(
      fill.color,
      fill.opacity ?? 1.0,
      (fill as any).variableColorName,
    );
  } else if (
    fill &&
    (fill.type === "GRADIENT_LINEAR" ||
      fill.type === "GRADIENT_ANGULAR" ||
      fill.type === "GRADIENT_RADIAL")
  ) {
    if (fill.gradientStops.length > 0) {
      const stop = fill.gradientStops[0];
      return flutterColor(
        stop.color,
        stop.color.a * (fill.opacity ?? 1.0),
        (stop as any).variableColorName,
      );
    }
  }

  return "";
};

/**
 * Get box decoration properties for a Flutter node
 */
export const flutterBoxDecorationColor = (
  node: NormalizedNode,
  propertyPath: string,
  imagePlaceholderMode: ImagePlaceholderMode = "remote",
): Record<string, string> => {
  let fills: ReadonlyArray<Paint>;
  fills = node[propertyPath as keyof NormalizedNode] as ReadonlyArray<Paint>;

  const fill = retrieveTopFill(fills);

  if (fill && fill.type === "SOLID") {
    const opacity = fill.opacity ?? 1.0;
    return {
      color: flutterColor(fill.color, opacity, (fill as any).variableColorName),
    };
  } else if (
    fill?.type === "GRADIENT_LINEAR" ||
    fill?.type === "GRADIENT_RADIAL" ||
    fill?.type === "GRADIENT_ANGULAR"
  ) {
    return { gradient: flutterGradient(fill, node) };
  } else if (fill?.type === "IMAGE") {
    return {
      image: flutterDecorationImage(node, fill, imagePlaceholderMode),
    };
  }

  return {};
};

export const flutterDecorationImage = (
  node: NormalizedNode,
  fill: ImagePaint,
  imagePlaceholderMode: ImagePlaceholderMode = "remote",
) => {
  return generateWidgetCode("DecorationImage", {
    image: `NetworkImage("${getPlaceholderImage(
      node.width,
      node.height,
      node.id,
      imagePlaceholderMode,
    )}")`,
    fit: imagePlaceholderMode === "remote" ? fitToBoxFit(fill) : "BoxFit.fill",
  });
};

const fitToBoxFit = (fill: ImagePaint): string => {
  switch (fill.scaleMode) {
    case "FILL":
      return "BoxFit.cover"; // FILL in Figma covers the entire area, similar to BoxFit.cover
    case "FIT":
      return "BoxFit.contain"; // FIT in Figma fits the image while maintaining aspect ratio, like BoxFit.contain
    case "STRETCH":
      return "BoxFit.fill"; // STRETCH in Figma stretches the image, like BoxFit.fill
    case "TILE":
      return "BoxFit.none"; // TILE doesn't have a direct equivalent, but BoxFit.none is closest
    default:
      return "BoxFit.cover";
  }
};

export const flutterGradient = (
  fill: GradientPaint,
  size?: GradientSize,
): string => {
  switch (fill.type) {
    case "GRADIENT_LINEAR":
      return flutterLinearGradient(fill, size);
    case "GRADIENT_RADIAL":
      return flutterRadialGradient(fill, size);
    case "GRADIENT_ANGULAR":
      return flutterAngularGradient(fill);
    default:
      return "";
  }
};

export function flutterGradientStops(fill: GradientPaint) {
  const opacity = fill.opacity ?? 1;
  const colors = fill.gradientStops.map((stop) =>
    flutterColor(
      stop.color,
      stop.color.a * opacity,
      "variableColorName" in stop && typeof stop.variableColorName === "string"
        ? stop.variableColorName
        : undefined,
    ),
  );
  return {
    colors: `[${colors.join(", ")}]`,
    stops: `[${fill.gradientStops.map((stop) => stop.position).join(", ")}]`,
  };
}

const flutterLinearGradient = (
  fill: GradientPaint,
  size?: GradientSize,
): string => {
  const { start, end } = linearGradientAxis(fill, size);
  return generateWidgetCode("LinearGradient", {
    begin: figmaToFlutterAlignment(start.x, start.y),
    end: figmaToFlutterAlignment(end.x, end.y),
    ...flutterGradientStops(fill),
  });
};

export function flutterRadialGeometry(
  fill: GradientPaint,
  size?: GradientSize,
) {
  const [center, main, cross] = fill.gradientHandlePositions;
  const x = main.x - center.x;
  const y = main.y - center.y;
  const u = cross ? cross.x - center.x : 0;
  const v = cross ? cross.y - center.y : 0;
  const radius = Math.max(Math.hypot(x, y), Math.hypot(u, v));
  // A circular paint on a square layer already matches Flutter's native radius.
  const circular =
    size?.width === size?.height &&
    Math.abs(x * u + y * v) < 1e-8 &&
    Math.abs(x * x + y * y - u * u - v * v) < 1e-8;
  const alignment = figmaToFlutterAlignment(center.x, center.y);
  if (circular || !(x * v - y * u))
    return { center: alignment, radius: gradientNumber(radius), transform: "" };
  const offset = (dx: number, dy: number) =>
    `Offset(${gradientNumber(dx)}, ${gradientNumber(dy)})`;
  return {
    center: alignment,
    radius: 1,
    transform: `const FigmaRadialTransform(${alignment}, ${offset(x, y)}, ${offset(u, v)})`,
  };
}

const flutterRadialGradient = (
  fill: GradientPaint,
  size?: GradientSize,
): string =>
  generateWidgetCode("RadialGradient", {
    ...flutterRadialGeometry(fill, size),
    ...flutterGradientStops(fill),
  });

// Alignment is relative to the layer. Rounding to two decimals can move a
// gradient by several pixels on wide frames.
function gradientNumber(value: number) {
  const rounded = Number(value.toFixed(8));
  const short = numberToFixedString(rounded);
  return Number(short) === rounded ? short : String(rounded);
}

/**
 * Convert Figma's normalized coordinates (0 to 1) to Flutter's Alignment (-1 to 1)
 * @param x Figma's x coordinate (0 to 1)
 * @param y Figma's y coordinate (0 to 1)
 * @returns Flutter's Alignment string
 */
const figmaToFlutterAlignment = (x: number, y: number): string => {
  const alignmentX = x * 2 - 1;
  const alignmentY = y * 2 - 1;
  return `Alignment(${gradientNumber(alignmentX)}, ${gradientNumber(alignmentY)})`;
};

export const flutterAngularGradient = (fill: GradientPaint): string => {
  const [center, start] = fill.gradientHandlePositions;
  // Both use a clockwise bearing from the positive x-axis. A GradientRotation
  // would also rotate an off-center gradient around the paint box's center.
  const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
  return generateWidgetCode("SweepGradient", {
    center: figmaToFlutterAlignment(center.x, center.y),
    startAngle: String(startAngle),
    endAngle: String(startAngle + 2 * Math.PI),
    // Wrap the sector across the positive x-axis when its start is rotated.
    tileMode: "TileMode.repeated",
    ...flutterGradientStops(fill),
  });
};

/**
 * Convert opacity (0-1) to alpha (0-255)
 */
const opacityToAlpha = (opacity: number) => {
  return numberToFixedString(opacity);
};

export const flutterColor = (
  color: RGB,
  opacity: number,
  variableColorName?: string,
): string => {
  const sum = color.r + color.g + color.b;
  let colorCode = "";

  if (sum === 0) {
    colorCode =
      opacity === 1
        ? "Colors.black"
        : `Colors.black.withValues(alpha: ${opacityToAlpha(opacity)})`;
  } else if (sum === 3) {
    colorCode =
      opacity === 1
        ? "Colors.white"
        : `Colors.white.withValues(alpha: ${opacityToAlpha(opacity)})`;
  } else {
    // Always use full 8-digit hex which includes alpha channel
    colorCode = `const Color(0x${rgbTo8hex(color, opacity).toUpperCase()})`;
  }

  // Add variable name as a comment if it exists
  if (variableColorName) {
    return `${colorCode} /* ${variableColorName} */`;
  }

  return colorCode;
};
