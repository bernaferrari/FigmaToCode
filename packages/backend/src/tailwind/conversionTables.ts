import { tailwindSpacingPixels } from "types/src/tailwindSpacing";
import type { TailwindSettings } from "types";
import { nearestColorFrom } from "../nearest-color/nearestColor";
import { numberToFixedString } from "../common/numToAutoFixed";
import { config } from "./tailwindConfig";
import { rgbTo6hex } from "../common/color";

export const nearestValue = (goal: number, array: Array<number>): number => {
  return array.reduce((prev, curr) => {
    return Math.abs(curr - goal) < Math.abs(prev - goal) ? curr : prev;
  });
};

// New function to get nearest value only if it's within acceptable threshold
export const nearestValueWithThreshold = (
  settings: TailwindSettings,
  goal: number,
  array: Array<number>,
  thresholdPercent: number = settings.thresholdPercent,
): number | null => {
  const nearest = nearestValue(goal, array);
  const diff = Math.abs(nearest - goal);
  const percentDiff =
    goal === 0 ? (diff === 0 ? 0 : Infinity) : (diff / Math.abs(goal)) * 100;

  if (percentDiff <= thresholdPercent) {
    return nearest;
  }
  return null;
};

export const exactValue = (
  goal: number,
  array: Array<number>,
): number | null => {
  for (let i = 0; i < array.length; i++) {
    const diff = Math.abs(goal - array[i]);

    if (diff <= 1e-9) {
      return array[i];
    }
  }

  return null;
};

/**
 * convert pixel values to Tailwind attributes.
 * by default, Tailwind uses rem, while Figma uses px.
 * Therefore, a conversion is necessary. Rem = Pixel / baseFontSize
 * Then, find in the corresponding table the closest value.
 */
const pxToRelativeUtility = (
  settings: TailwindSettings,
  value: number,
  conversionMap: Record<number, string>,
  unitSize = settings.baseFontSize || 16,
): string => {
  const keys = Object.keys(conversionMap).map((d) => +d);
  const relativeValue = value / unitSize;
  const convertedValue = exactValue(relativeValue, keys);

  if (convertedValue !== null) {
    return conversionMap[convertedValue];
  } else if (settings.roundTailwindValues) {
    // Only round if the nearest value is within acceptable threshold
    const thresholdValue = nearestValueWithThreshold(
      settings,
      relativeValue,
      keys,
    );

    if (thresholdValue !== null) {
      return conversionMap[thresholdValue];
    }
  }

  return `[${numberToFixedString(value)}px]`;
};

const pxToTailwind = (
  settings: TailwindSettings,
  value: number,
  conversionMap: Record<number, string>,
): string | null => {
  const keys = Object.keys(conversionMap).map((d) => +d);
  const convertedValue = exactValue(value, keys);

  if (convertedValue !== null) {
    return conversionMap[convertedValue];
  } else if (settings.roundTailwindValues) {
    // Only round if the nearest value is within acceptable threshold
    const thresholdValue = nearestValueWithThreshold(settings, value, keys);

    if (thresholdValue !== null) {
      return conversionMap[thresholdValue];
    }
  }

  return `[${numberToFixedString(value)}px]`;
};

export const pxToLetterSpacing = (
  settings: TailwindSettings,
  value: number,
  fontSize: number,
): string => {
  return pxToRelativeUtility(settings, value, config.letterSpacing, fontSize);
};

// Tailwind 4 accepts quarter multiples of --spacing (normally 0.25rem).
// Border and outline widths instead accept integer CSS pixels.
function dynamicLength(
  settings: TailwindSettings,
  value: number,
  kind: "spacing" | "stroke",
): string {
  if (kind === "spacing" && value === 1) return "px";
  const step = kind === "spacing" ? tailwindSpacingPixels(settings) / 4 : 1;
  const count = value / step;
  if (count >= 0 && Number.isSafeInteger(Math.ceil(count))) {
    // Adjacent multiples suffice, even above the old scale's largest entry.
    // Keeping the lower candidate first preserves the tie-breaking rule.
    const candidates = [Math.floor(count), Math.ceil(count)];
    const match =
      exactValue(count, candidates) ??
      (settings.roundTailwindValues
        ? nearestValueWithThreshold(settings, count, candidates)
        : null);
    if (match !== null) return String(kind === "spacing" ? match / 4 : match);
  }
  return `[${numberToFixedString(value)}px]`;
}

export const pxToLineHeight = (
  settings: TailwindSettings,
  value: number,
): string => {
  if (settings.useTailwind4) return dynamicLength(settings, value, "spacing");
  return pxToRelativeUtility(settings, value, config.lineHeight);
};

export const pxToFontSize = (
  settings: TailwindSettings,
  value: number,
): string => {
  return pxToRelativeUtility(settings, value, config.fontSize);
};

export const pxToBorderRadius = (
  settings: TailwindSettings,
  value: number,
): string => {
  const conversionMap = settings.useTailwind4
    ? config.borderRadiusV4
    : config.borderRadius;
  return pxToRelativeUtility(settings, value, conversionMap);
};

export const pxToBorderWidth = (
  settings: TailwindSettings,
  value: number,
): string | null => {
  if (settings.useTailwind4) {
    const width = dynamicLength(settings, value, "stroke");
    return width === "1" ? "DEFAULT" : width;
  }
  return pxToTailwind(settings, value, config.border);
};

export const pxToOutline = (
  settings: TailwindSettings,
  value: number,
): string | null => {
  if (settings.useTailwind4) return dynamicLength(settings, value, "stroke");
  return pxToTailwind(settings, value, config.outline);
};

export const pxToBlur = (
  settings: TailwindSettings,
  value: number,
): string | null => {
  const conversionMap = settings.useTailwind4 ? config.blurV4 : config.blur;
  return pxToTailwind(settings, value, conversionMap);
};

export const pxToLayoutSize = (
  settings: TailwindSettings,
  value: number,
): string => {
  if (settings.useTailwind4) return dynamicLength(settings, value, "spacing");
  if (value === 1) return "px";
  const scale = (settings.baseFontSize || 16) / 16;
  const utility = pxToRelativeUtility(
    settings,
    value,
    config.layoutSize,
    scale,
  );
  // The px utility is always one physical CSS pixel, regardless of the rem size.
  return utility === "px" && scale !== 1
    ? `[${numberToFixedString(value)}px]`
    : utility;
};

export const opacityUtilityValue = (
  settings: TailwindSettings,
  opacity: number,
): string => {
  const percent = Number((opacity * 100).toFixed(4));
  const named =
    exactValue(percent, config.opacity) ??
    (settings.roundTailwindValues
      ? nearestValueWithThreshold(settings, percent, config.opacity)
      : null);
  return named === null ? `[${percent}%]` : String(named);
};

export const nearestColor = nearestColorFrom(Object.keys(config.color));

/**
 * @return Tailwind color name and Hex value with leading #
 */
export const nearestColorFromRgb = (color: RGB) => {
  // figma uses r,g,b in [0, 1], while nearestColor uses it in [0, 255]
  const colorMultiplied = {
    r: color.r * 255,
    g: color.g * 255,
    b: color.b * 255,
  };
  const value = nearestColor(colorMultiplied);
  const name = config.color[value];
  return { name, value };
};

/**
 * Get color information based on given color and user settings
 *
 * Returns type, name, hex and meta values
 */
export function getColorInfo(
  settings: TailwindSettings,
  fill: SolidPaint | ColorStop,
) {
  // variables
  let colorName: string;
  let colorType: "arbitrary" | "tailwind" | "variable";
  let hex: string = "#" + rgbTo6hex(fill.color);
  let meta: string = "";

  // variable
  if ((fill as any).variableColorName) {
    // Use pre-computed variable name if available
    colorName = (fill as any).variableColorName; // || variableToColorName(fill.boundVariables.color);
    colorType = "variable";
    meta = "custom";

    return {
      colorType,
      colorName,
      hex,
      meta,
    };
  }

  // Check for pure black/white first
  if (fill.color.r === 0 && fill.color.g === 0 && fill.color.b === 0) {
    return {
      colorType: "tailwind",
      colorName: "black",
      hex: "#000000",
      meta: "",
    };
  } else if (fill.color.r === 1 && fill.color.g === 1 && fill.color.b === 1) {
    return {
      colorType: "tailwind",
      colorName: "white",
      hex: "#ffffff",
      meta: "",
    };
  } else {
    // get tailwind color as comparison
    const { name, value } = nearestColorFromRgb(fill.color);

    // The lookup table uses v3 colors. The v4 palette changed to OKLCH.
    if (
      settings.roundTailwindColors ||
      (!settings.useTailwind4 && hex === value)
    ) {
      colorName = name;
      colorType = "tailwind";
      if (hex !== value) {
        meta = "rounded";
      }

      // must come last, as previous comparison
      hex = value;
    }

    // exact color
    else {
      colorName = `[${hex}]`;
      colorType = "arbitrary";
    }
  }

  return {
    colorType,
    colorName,
    hex,
    meta,
  };
}
