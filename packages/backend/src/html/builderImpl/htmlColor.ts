import {
  linearGradientAxis,
  type GradientSize,
} from "../../common/linearGradient";
import { numberToFixedString } from "../../common/numToAutoFixed";
import { formatWithJSX } from "../../common/parseJSX";
import { retrieveTopFill } from "../../common/retrieveFill";
import { GradientPaint, Paint } from "../../api_types";

// Paint opacity belongs to the layer, even when a theme overrides the fallback.
export function withPaintOpacity(color: string, opacity: number): string {
  if (opacity === 1) return color;
  const percent = Number((opacity * 100).toFixed(4));
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

/**
 * Helper to process a color with variable binding if present
 */
export const processColorWithVariable = (fill: {
  color: RGB;
  opacity?: number;
  variableColorName?: string;
}): string => {
  const opacity = fill.opacity ?? 1;

  if (fill.variableColorName) {
    const varName = fill.variableColorName;
    const fallbackColor = htmlColor(fill.color);
    return withPaintOpacity(`var(--${varName}, ${fallbackColor})`, opacity);
  }
  return htmlColor(fill.color, opacity);
};

/**
 * Extract color, opacity, and bound variable from a fill
 */
const getColorAndVariable = (
  fill: Paint,
): {
  color: RGB;
  opacity: number;
  variableColorName?: string;
} => {
  if (fill.type === "SOLID") {
    return {
      color: fill.color,
      opacity: fill.opacity ?? 1,
      variableColorName: (fill as any).variableColorName,
    };
  } else if (
    (fill.type === "GRADIENT_LINEAR" ||
      fill.type === "GRADIENT_RADIAL" ||
      fill.type === "GRADIENT_ANGULAR" ||
      fill.type === "GRADIENT_DIAMOND") &&
    fill.gradientStops.length > 0
  ) {
    const firstStop = fill.gradientStops[0];
    return {
      color: firstStop.color,
      opacity: (fill.opacity ?? 1) * (firstStop.color.a ?? 1),
      variableColorName: (firstStop as any).variableColorName,
    };
  }
  return { color: { r: 0, g: 0, b: 0 }, opacity: 0 };
};

/**
 * Convert fills to an HTML color string
 */
export const htmlColorFromFills = (
  fills: ReadonlyArray<Paint> | undefined,
): string => {
  const fill = retrieveTopFill(fills);
  if (fill) {
    const colorInfo = getColorAndVariable(fill);
    return processColorWithVariable(colorInfo);
  }
  return "";
};

/**
 * Convert fills to an HTML color string
 */
export const htmlColorFromFill = (fill: Paint): string => {
  return processColorWithVariable(fill as any);
};

/**
 * Convert RGB color to CSS color string
 */
export const htmlColor = (color: RGB, alpha: number = 1): string => {
  if (color.r === 1 && color.g === 1 && color.b === 1 && alpha === 1) {
    return "white";
  }
  if (color.r === 0 && color.g === 0 && color.b === 0 && alpha === 1) {
    return "black";
  }
  if (alpha === 1) {
    const r = Math.round(color.r * 255);
    const g = Math.round(color.g * 255);
    const b = Math.round(color.b * 255);
    const toHex = (num: number): string => num.toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
  }
  const r = numberToFixedString(color.r * 255);
  const g = numberToFixedString(color.g * 255);
  const b = numberToFixedString(color.b * 255);
  const a = numberToFixedString(alpha);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
};

/**
 * Process a single gradient stop
 */
const processGradientStop = (
  stop: ColorStop,
  fillOpacity: number = 1,
  positionMultiplier: number = 100,
  unit: string = "%",
): string => {
  const fillInfo = {
    color: stop.color,
    opacity: (stop.color.a ?? 1) * fillOpacity,
    boundVariables: stop.boundVariables,
    variableColorName: (stop as any).variableColorName,
  };

  const color = processColorWithVariable(fillInfo);
  const position = `${Number((stop.position * positionMultiplier).toFixed(4))}${unit}`;
  return `${color} ${position}`;
};

/**
 * Process all gradient stops for a gradient
 */
const processGradientStops = (
  stops: ReadonlyArray<ColorStop>,
  fillOpacity: number = 1,
  positionMultiplier: number = 100,
  unit: string = "%",
): string => {
  return stops
    .map((stop) =>
      processGradientStop(stop, fillOpacity, positionMultiplier, unit),
    )
    .join(", ");
};

/**
 * Determine the appropriate gradient function based on fill type
 */
export const htmlGradientFromFills = (
  fill: Paint,
  size?: GradientSize,
): string => {
  if (!fill) return "";
  switch (fill.type) {
    case "GRADIENT_LINEAR":
      return htmlLinearGradient(fill, size);
    case "GRADIENT_ANGULAR":
      return htmlAngularGradient(fill);
    case "GRADIENT_RADIAL":
      return htmlRadialGradient(fill);
    case "GRADIENT_DIAMOND":
      return htmlDiamondGradient(fill);
    default:
      return "";
  }
};

export type { GradientSize } from "../../common/linearGradient";

// CSS centers its gradient line and extends it to the projected corners.
// Map Figma's normalized handles into layer pixels before projecting stops.
export function linearGradientGeometry(
  fill: GradientPaint,
  size?: GradientSize,
) {
  const { start, end } = linearGradientAxis(fill, size);
  const width = size?.width || 1;
  const height = size?.height || 1;
  const dx = (end.x - start.x) * width;
  const dy = (end.y - start.y) * height;
  const span = Math.abs(dx) * width + Math.abs(dy) * height;
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 450) % 360;
  const offset = (start.x - 0.5) * width * dx + (start.y - 0.5) * height * dy;
  const stops = fill.gradientStops.map((stop) => ({
    ...stop,
    position: span
      ? 0.5 + (offset + stop.position * (dx * dx + dy * dy)) / span
      : stop.position,
  }));
  return { angle: Number(angle.toFixed(4)) % 360, stops };
}

export const htmlLinearGradient = (
  fill: GradientPaint,
  size?: GradientSize,
) => {
  const { angle, stops } = linearGradientGeometry(fill, size);
  const mappedFill = processGradientStops(stops, fill.opacity ?? 1);
  return `linear-gradient(${angle}deg, ${mappedFill})`;
};

/**
 * Generate CSS radial gradient
 */
export const htmlRadialGradient = (fill: GradientPaint) => {
  const [center, h1, h2] = fill.gradientHandlePositions;
  const cx = center.x * 100; // Center X as percentage
  const cy = center.y * 100; // Center Y as percentage
  // CSS radial gradients are axis-aligned. Project both handles onto each
  // axis so a quarter turn swaps the radii and oblique ellipses keep their bounds.
  const rx = Math.hypot(h1.x - center.x, h2.x - center.x) * 100;
  const ry = Math.hypot(h1.y - center.y, h2.y - center.y) * 100;
  const mappedStops = processGradientStops(
    fill.gradientStops,
    fill.opacity ?? 1,
  );
  return `radial-gradient(ellipse ${rx.toFixed(2)}% ${ry.toFixed(2)}% at ${cx.toFixed(2)}% ${cy.toFixed(2)}%, ${mappedStops})`;
};

/**
 * Generate CSS conic (angular) gradient
 */
export const htmlAngularGradient = (fill: GradientPaint) => {
  const [center, _, startDirection] = fill.gradientHandlePositions;
  const cx = center.x * 100; // Center X as percentage
  const cy = center.y * 100; // Center Y as percentage
  // Calculate the starting angle
  const dx = startDirection.x - center.x;
  const dy = startDirection.y - center.y;
  let angle = Math.atan2(dy, dx) * (180 / Math.PI); // Convert to degrees
  angle = (angle + 360) % 360; // Normalize to 0-360 degrees
  const mappedFill = processGradientStops(
    fill.gradientStops,
    fill.opacity ?? 1,
    360,
    "deg",
  );
  return `conic-gradient(from ${angle.toFixed(0)}deg at ${cx.toFixed(2)}% ${cy.toFixed(2)}%, ${mappedFill})`;
};

/**
 * Generate CSS diamond gradient (approximation using four linear gradients)
 */
export const htmlDiamondGradient = (fill: GradientPaint) => {
  const stops = processGradientStops(
    fill.gradientStops,
    fill.opacity ?? 1,
    50,
    "%",
  );
  const gradientConfigs = [
    { direction: "to bottom right", position: "bottom right" },
    { direction: "to bottom left", position: "bottom left" },
    { direction: "to top left", position: "top left" },
    { direction: "to top right", position: "top right" },
  ];
  return gradientConfigs
    .map(
      ({ direction, position }) =>
        `linear-gradient(${direction}, ${stops}) ${position} / 50% 50% no-repeat`,
    )
    .join(", ");
};

/**
 * Build CSS background value from an array of paints
 */
export function buildBackground(
  paints: readonly Paint[],
  imageURL?: string,
  size?: GradientSize,
) {
  const layers = [...paints].reverse().flatMap((paint) => {
    if (paint.visible === false) return [];
    const color = paint.type === "SOLID" ? htmlColorFromFill(paint) : "";
    const image =
      paint.type === "IMAGE" && imageURL
        ? `url(${imageURL}) center / 100% 100% no-repeat`
        : htmlGradientFromFills(paint, size);
    return color || image ? [{ color, image, mode: paint.blendMode }] : [];
  });
  const last = layers[layers.length - 1];
  const images = last?.color ? layers.slice(0, -1) : layers;
  const values = images.map(
    ({ color, image }) =>
      image || `linear-gradient(0deg, ${color} 0%, ${color} 100%)`,
  );
  if (last?.color) values.push(last.color);
  const blendModes = images.map(({ mode }) =>
    !mode ||
    mode === "PASS_THROUGH" ||
    mode === "LINEAR_DODGE" ||
    mode === "LINEAR_BURN"
      ? "normal"
      : mode.toLowerCase().replaceAll("_", "-"),
  );
  return {
    background: values.join(", "),
    blend: blendModes.some((mode) => mode !== "normal")
      ? blendModes.join(", ")
      : "",
  };
}

export function backgroundStyles(
  paints: readonly Paint[],
  jsx: boolean,
  imageURL?: string,
  size?: GradientSize,
) {
  const { background, blend } = buildBackground(paints, imageURL, size);
  const styles: string[] = [];
  if (background) styles.push(formatWithJSX("background", jsx, background));
  if (blend) styles.push(formatWithJSX("background-blend-mode", jsx, blend));
  return styles;
}
