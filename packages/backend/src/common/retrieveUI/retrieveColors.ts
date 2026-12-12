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
import type { NormalizedNode } from "../../normalizedNode";
import { processColorVariables } from "../../altNodes/pluginColorVariables";
import { composePaint } from "../../compose/builderImpl/composeColor";

export const retrieveGenericSolidUIColors = async (
  settings: PluginSettings,
): Promise<Array<SolidColorConversion>> => {
  const selectionColors = figma.getSelectionColors();
  if (!selectionColors || selectionColors.paints.length === 0) return [];

  const paints = await Promise.all(
    selectionColors.paints.map(async (d) => {
      const paint = toExportPaint(d);
      if (!paint) return;
      if (settings.useColorVariables) await processColorVariables(paint);

      return paint;
    }),
  );

  return solidPalette(paints, settings);
};

function solidPalette(
  paints: Iterable<ExportPaint | undefined>,
  settings: PluginSettings,
) {
  const colors = new Map<string, SolidColorConversion>();
  for (const paint of paints) {
    if (paint?.type !== "SOLID" || paint.visible === false) continue;
    const color = convertSolidColor(paint, settings);
    if (color) {
      const key = JSON.stringify([
        color.hex,
        paint.opacity ?? 1,
        color.exportValue,
      ]);
      if (!colors.has(key)) colors.set(key, color);
    }
  }
  return [...colors.values()].sort((a, b) => a.hex.localeCompare(b.hex));
}

export function collectLayerSolidColors(
  nodes: readonly NormalizedNode[],
  settings: PluginSettings,
) {
  const paints: ExportPaint[] = [];
  function visit(node: NormalizedNode) {
    if (node.visible === false) return;
    paints.push(...node.fills, ...node.strokes);
    if (node.type === "TEXT") {
      for (const run of node.styledTextSegments ?? [])
        paints.push(...run.fills);
    }
    if ("children" in node) node.children.forEach(visit);
  }
  nodes.forEach(visit);
  return solidPalette(paints, settings);
}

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
    opacity,
    colorName: "",
    exportValue: "",
    contrastBlack: calculateContrastRatio(fill.color, black),
    contrastWhite: calculateContrastRatio(fill.color, white),
  };

  if (settings.framework === "Flutter") {
    output.exportValue = flutterColor(fill.color, opacity);
  } else if (settings.framework === "HTML") {
    output.exportValue = htmlColorFromFill(fill);
  } else if (settings.framework === "Tailwind") {
    // Pass true to use CSS variable syntax for variables
    const color = tailwindColor(settings, fill, true);
    output.colorName = color.colorName;
    output.exportValue = prefixUtilities(color.exportValue, settings);
  } else if (settings.framework === "SwiftUI") {
    output.exportValue = swiftuiColor(fill.color, opacity);
  } else if (settings.framework === "Compose") {
    output.exportValue = composePaint(fill) ?? "";
  }

  return output;
};

export const retrieveGenericLinearGradients = async (
  settings: PluginSettings,
): Promise<Array<LinearGradientConversion>> => {
  const selectionColors = figma.getSelectionColors();

  if (!selectionColors || selectionColors.paints.length === 0) return [];

  const gradients = await Promise.all(
    selectionColors.paints.map(async (paint) => {
      if (paint.type === "GRADIENT_LINEAR" && paint.visible !== false) {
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
          case "Compose":
            exportValue = composePaint(fill) ?? "";
            break;
        }
        return {
          cssPreview: htmlGradientFromFills(fill),
          exportValue,
        };
      }
    }),
  );

  return gradients.filter((entry) => entry !== undefined);
};
