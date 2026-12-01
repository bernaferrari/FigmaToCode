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

    if (diff <= 0.05) {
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
const pxToRemToTailwind = (
  settings: TailwindSettings,
  value: number,
  conversionMap: Record<number, string>,
): string => {
  const keys = Object.keys(conversionMap).map((d) => +d);
  // Use the configured base font size or fall back to default 16px
  const baseFontSize = settings.baseFontSize || 16;
  const remValue = value / baseFontSize;
  const convertedValue = exactValue(remValue, keys);

  if (convertedValue !== null) {
    return conversionMap[convertedValue];
  } else if (settings.roundTailwindValues) {
    // Only round if the nearest value is within acceptable threshold
    const thresholdValue = nearestValueWithThreshold(settings, remValue, keys);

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
): string => {
  return pxToRemToTailwind(settings, value, config.letterSpacing);
};

export const pxToLineHeight = (
  settings: TailwindSettings,
  value: number,
): string => {
  return pxToRemToTailwind(settings, value, config.lineHeight);
};

export const pxToFontSize = (
  settings: TailwindSettings,
  value: number,
): string => {
  return pxToRemToTailwind(settings, value, config.fontSize);
};

export const pxToBorderRadius = (
  settings: TailwindSettings,
  value: number,
): string => {
  const conversionMap = settings.useTailwind4
    ? config.borderRadiusV4
    : config.borderRadius;
  return pxToRemToTailwind(settings, value, conversionMap);
};

export const pxToBorderWidth = (
  settings: TailwindSettings,
  value: number,
): string | null => {
  return pxToTailwind(settings, value, config.border);
};

export const pxToOutline = (
  settings: TailwindSettings,
  value: number,
): string | null => {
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
  // Scale the input value according to the base font size ratio
  const baseFontSize = settings.baseFontSize || 16;
  // If baseFontSize is different than 16, we need to adjust the pixel value
  // For example, with baseFontSize=14, 7px should match with the key for 8px (w-2)
  const scaledValue = (value * 16) / baseFontSize;

  // Use pxToTailwind directly with the scaled value, since the keys in config.layoutSize
  // are likely in pixels based on a 16px base font size
  const result = pxToTailwind(settings, scaledValue, config.layoutSize);
  return result !== null ? result : `[${numberToFixedString(value)}px]`;
};

export const nearestOpacity = (nodeOpacity: number): number => {
  return nearestValue(nodeOpacity * 100, config.opacity);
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

export const variableToColorName = async (id: string) => {
  return (
    (await figma.variables.getVariableByIdAsync(id))?.name
      .replaceAll("/", "-")
      .replaceAll(" ", "-") || id.toLowerCase().replaceAll(":", "-")
  );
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

    // round color
    if (settings.roundTailwindColors || hex === value) {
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
