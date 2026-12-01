import { prefixUtilities } from "types/src/tailwindPrefix";
import { rgbTo6hex } from "../color";
import {
  swiftuiColor,
  swiftuiGradient,
} from "../../swiftui/builderImpl/swiftuiColor";
import {
  tailwindColor,
  tailwindGradient,
} from "../../tailwind/builderImpl/tailwindColor";
import {
  flutterColor,
  flutterGradient,
} from "../../flutter/builderImpl/flutterColor";
import {
  htmlColorFromFill,
  htmlGradientFromFills,
} from "../../html/builderImpl/htmlColor";
import { calculateContrastRatio } from "./commonUI";
import {
  LinearGradientConversion,
  SolidColorConversion,
  PluginSettings,
} from "types";
import { toExportPaint } from "../../altNodes/pluginPaint";
import type { Paint as ExportPaint } from "../../api_types";
import { processColorVariables } from "../../altNodes/jsonNodeConversion";

export const retrieveGenericSolidUIColors = async (
  settings: PluginSettings,
): Promise<Array<SolidColorConversion>> => {
  const selectionColors = figma.getSelectionColors();
  if (!selectionColors || selectionColors.paints.length === 0) return [];

  const colors: Array<SolidColorConversion> = [];

  // Process all paints in parallel to handle variables
  await Promise.all(
    selectionColors.paints.map(async (d) => {
      const paint = toExportPaint(d);
      if (!paint) return;
      if (settings.useColorVariables) await processColorVariables(paint);

      const fill = convertSolidColor(paint, settings);
      if (fill) {
        const exists = colors.find(
          (col) => col.exportValue === fill.exportValue,
        );
        if (!exists) {
          colors.push(fill);
        }
      }
    }),
  );

  return colors.sort((a, b) => a.hex.localeCompare(b.hex));
};

export const convertSolidColor = (
  fill: ExportPaint,
  settings: PluginSettings,
): SolidColorConversion | null => {
  const black = { r: 0, g: 0, b: 0 };
  const white = { r: 1, g: 1, b: 1 };

  if (fill.type !== "SOLID") return null;

  const opacity = fill.opacity ?? 1.0;
  const output = {
    hex: rgbTo6hex(fill.color).toUpperCase(),
    colorName: "",
    exportValue: "",
    contrastBlack: calculateContrastRatio(fill.color, black),
    contrastWhite: calculateContrastRatio(fill.color, white),
  };

  if (settings.framework === "Flutter") {
    output.exportValue = flutterColor(fill.color, opacity);
  } else if (settings.framework === "HTML") {
    output.exportValue = htmlColorFromFill(fill as any);
  } else if (settings.framework === "Tailwind") {
    // Pass true to use CSS variable syntax for variables
    const color = tailwindColor(settings, fill, true);
    output.colorName = color.colorName;
    output.exportValue = prefixUtilities(color.exportValue, settings);
  } else if (settings.framework === "SwiftUI") {
    output.exportValue = swiftuiColor(fill.color, opacity);
  }

  return output;
};

export const retrieveGenericLinearGradients = async (
  settings: PluginSettings,
): Promise<Array<LinearGradientConversion>> => {
  const selectionColors = figma.getSelectionColors();
  const colorStr: Array<LinearGradientConversion> = [];

  if (!selectionColors || selectionColors.paints.length === 0) return [];

  // Process all gradient paints
  await Promise.all(
    selectionColors.paints.map(async (paint) => {
      if (paint.type === "GRADIENT_LINEAR") {
        const fill = toExportPaint(paint);
        if (fill?.type !== "GRADIENT_LINEAR") return;
        if (settings.useColorVariables) await processColorVariables(fill);
        let exportValue = "";
        switch (settings.framework) {
          case "Flutter":
            exportValue = flutterGradient(fill);
            break;
          case "HTML":
            exportValue = htmlGradientFromFills(fill);
            break;
          case "Tailwind":
            exportValue = prefixUtilities(
              tailwindGradient(settings, fill),
              settings,
            );
            break;
          case "SwiftUI":
            exportValue = swiftuiGradient(fill);
            break;
        }
        colorStr.push({
          cssPreview: htmlGradientFromFills(fill),
          exportValue,
        });
      }
    }),
  );

  return colorStr;
};
