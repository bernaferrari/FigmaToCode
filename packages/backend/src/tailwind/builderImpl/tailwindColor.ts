import type { TailwindSettings, TailwindColorType } from "types";

import { getColorInfo, opacityUtilityValue } from "../conversionTables";

import { retrieveTopFill } from "../../common/retrieveFill";

import {
  htmlGradientFromFills,
  withPaintOpacity,
  linearGradientGeometry,
  type GradientSize,
} from "../../html/builderImpl/htmlColor";
import { GradientPaint, Paint } from "../../api_types";

/**
 * Get a tailwind color value object
 * @param fill
 * @param useVarSyntax Whether to use CSS variable syntax for variables
 */
export function tailwindColor(
  settings: TailwindSettings,
  fill: SolidPaint,
  useVarSyntax: boolean = false,
) {
  const { hex, colorType, colorName, meta } = getColorInfo(settings, fill);
  const exportValue = tailwindSolidColor(settings, fill, "bg", useVarSyntax);
  return {
    exportValue,
    colorName,
    colorType,
    hex,
    meta,
  };
}

/**
 * Calculate effective opacity from a fill or color stop
 * @param fill The color fill or stop to process
 * @param parentOpacity Optional parent opacity to factor in
 * @returns The calculated effective opacity value
 */
function calculateEffectiveOpacity(
  fill: SolidPaint | ColorStop,
  parentOpacity?: number,
): number {
  let effectiveOpacity =
    typeof parentOpacity === "number" ? parentOpacity : 1.0;

  // Apply fill-specific opacity
  if ("opacity" in fill && typeof fill.opacity === "number") {
    effectiveOpacity *= fill.opacity;
  }

  // For ColorStop, also consider the alpha channel in the color
  if ("color" in fill && "a" in fill.color) {
    effectiveOpacity *= fill.color.a;
  }

  return effectiveOpacity;
}

function colorValue(
  settings: TailwindSettings,
  fill: SolidPaint | ColorStop,
  parentOpacity = 1,
  useVarSyntax = false,
) {
  const { colorName, colorType, hex } = getColorInfo(settings, fill);
  const opacity = calculateEffectiveOpacity(fill, parentOpacity);
  if (
    colorType === "variable" &&
    (useVarSyntax || typeof settings.imagePlaceholderMode === "object")
  ) {
    const color = withPaintOpacity(`var(--${colorName},${hex})`, opacity);
    return `[color:${color.replaceAll(" ", "_")}]`;
  }
  return opacity === 1
    ? colorName
    : `${colorName}/${opacityUtilityValue(settings, opacity)}`;
}

export function tailwindSolidColor(
  settings: TailwindSettings,
  fill: SolidPaint | ColorStop,
  kind: TailwindColorType,
  useVarSyntax = false,
) {
  return `${kind}-${colorValue(settings, fill, 1, useVarSyntax)}`;
}

export function tailwindColorFromFills(
  settings: TailwindSettings,
  fills: ReadonlyArray<Paint>,
  kind: TailwindColorType,
): string {
  const fill = retrieveTopFill(fills);
  if (fill?.type === "SOLID") return tailwindSolidColor(settings, fill, kind);
  if (fill && "gradientStops" in fill && fill.gradientStops.length)
    return `${kind}-${colorValue(settings, fill.gradientStops[0], fill.opacity)}`;
  return "";
}

const cardinalDirection = new Map([
  [0, "t"],
  [90, "r"],
  [180, "b"],
  [270, "l"],
]);

export function tailwindGradientFromFills(
  settings: TailwindSettings,
  fills: ReadonlyArray<Paint>,
  size?: GradientSize,
): string {
  const fill = retrieveTopFill(fills);
  return fill && "gradientStops" in fill
    ? tailwindGradient(settings, fill, size)
    : "";
}

// Named stops support one intermediate color. Use a single CSS image utility
// for more complex gradients to retain every stop and the radial handles.
export function tailwindGradient(
  settings: TailwindSettings,
  fill: GradientPaint,
  size?: GradientSize,
): string {
  if (!fill.gradientStops.length || fill.type === "GRADIENT_DIAMOND") return "";
  if (fill.type === "GRADIENT_LINEAR" && fill.gradientStops.length <= 3) {
    const { angle, stops } = linearGradientGeometry(fill, size);
    const direction = cardinalDirection.get(angle);
    if (
      direction &&
      stops.length >= 2 &&
      stops.every((stop) => stop.position >= 0 && stop.position <= 1)
    ) {
      const base = settings.useTailwind4 ? "bg-linear-to-" : "bg-gradient-to-";
      const classes = [base + direction];
      stops.forEach((stop, index) => {
        const prefix =
          index === 0 ? "from" : index === stops.length - 1 ? "to" : "via";
        classes.push(`${prefix}-${colorValue(settings, stop, fill.opacity)}`);
        const percent = Number((stop.position * 100).toFixed(4));
        if (percent !== (index * 100) / (stops.length - 1))
          classes.push(`${prefix}-[${percent}%]`);
      });
      return classes.join(" ");
    }
  }
  const css = htmlGradientFromFills(fill, size);
  return `bg-[${css.replace(/\s+/g, "_")}]`;
}
