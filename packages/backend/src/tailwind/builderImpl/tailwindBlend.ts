import { reflectionMatrix } from "../../common/commonPosition";
import type { NormalizedNode } from "../../normalizedNode";
import { Paint } from "../../api_types";
import { numberToFixedString } from "../../common/numToAutoFixed";
import type { TailwindSettings } from "types";
import { exactValue, opacityUtilityValue } from "../conversionTables";

export const tailwindOpacity = (
  settings: TailwindSettings,
  node: NormalizedNode,
): string =>
  node.opacity !== undefined && node.opacity !== 1
    ? `opacity-${opacityUtilityValue(settings, node.opacity)}`
    : "";

// https://tailwindcss.com/docs/mix-blend-mode
export const tailwindBlendMode = (node: NormalizedNode): string => {
  if (node.blendMode !== "NORMAL" && node.blendMode !== "PASS_THROUGH") {
    switch (node.blendMode) {
      case "MULTIPLY":
        return "mix-blend-multiply";
      case "SCREEN":
        return "mix-blend-screen";
      case "OVERLAY":
        return "mix-blend-overlay";
      case "DARKEN":
        return "mix-blend-darken";
      case "LIGHTEN":
        return "mix-blend-lighten";
      case "COLOR_DODGE":
        return "mix-blend-color-dodge";
      case "COLOR_BURN":
        return "mix-blend-color-burn";
      case "HARD_LIGHT":
        return "mix-blend-hard-light";
      case "SOFT_LIGHT":
        return "mix-blend-soft-light";
      case "DIFFERENCE":
        return "mix-blend-difference";
      case "EXCLUSION":
        return "mix-blend-exclusion";
      case "HUE":
        return "mix-blend-hue";
      case "SATURATION":
        return "mix-blend-saturation";
      case "COLOR":
        return "mix-blend-color";
      case "LUMINOSITY":
        return "mix-blend-luminosity";
    }
    return "";
  }
  return "";
};

/**
 * Convert a Figma background blend mode to a Tailwind bg-blend-* class
 *
 * @param paintArray The array of paint fills that may have blend modes
 * @returns Tailwind background blend mode class if applicable
 */
export const tailwindBackgroundBlendMode = (
  paintArray: ReadonlyArray<Paint>,
): string => {
  if (
    paintArray.length === 0 ||
    paintArray.every(
      (d) => d.blendMode === "NORMAL" || d.blendMode === "PASS_THROUGH",
    )
  ) {
    return "";
  }

  // Get the top fill's blend mode (in Figma, the last item is the top one)
  const topFill = paintArray[paintArray.length - 1];
  if (topFill.blendMode === "NORMAL" || topFill.blendMode === "PASS_THROUGH") {
    return "";
  }

  const blendMode =
    topFill.blendMode?.toLowerCase()?.replaceAll("_", "-") || "normal";
  return `bg-blend-${blendMode}`;
};

/**
 * https://tailwindcss.com/docs/visibility/
 * example: invisible
 */
export const tailwindVisibility = (node: NormalizedNode): string => {
  // [when testing] node.visible can be undefined

  // When something is invisible in Figma, it isn't gone. Groups can make use of it.
  // Therefore, instead of changing the visibility (which causes bugs in nested divs),
  // this plugin is going to ignore color and stroke
  if (node.visible !== undefined && !node.visible) {
    return "invisible";
  }
  return "";
};

export const tailwindRotation = (node: NormalizedNode): string => {
  const angle = -((node.rotation ?? 0) + (node.cumulativeRotation ?? 0));
  if (node.reflected)
    return `origin-top-left [transform:matrix(${reflectionMatrix(node).join(",")})]`;
  if (!angle) return "";
  const named = exactValue(Math.abs(angle), [1, 2, 3, 6, 12, 45, 90, 180]);
  const utility = named
    ? `${angle < 0 ? "-" : ""}rotate-${named}`
    : `rotate-[${numberToFixedString(angle)}deg]`;
  return `origin-top-left ${utility}`;
};
