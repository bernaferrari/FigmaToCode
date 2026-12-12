import { commonIsAbsolutePosition } from "../../common/commonPosition";
import type { TailwindSettings } from "types";
import type { NormalizedNode } from "../../normalizedNode";
import { pxToLayoutSize } from "../conversionTables";
import {
  hasFixedFlexMainSize,
  nodeSize,
  webFlexMinimums,
} from "../../common/nodeWidthHeight";
import { numberToFixedString } from "../../common/numToAutoFixed";
import { webAbsoluteLayout } from "../../common/webAbsoluteLayout";

/**
 * Formats a size value into a Tailwind class
 * Uses Tailwind's standard classes if there's a good match, otherwise uses arbitrary values
 */
const formatTailwindSizeValue = (
  settings: TailwindSettings,
  size: number,
  prefix: string,
): string => {
  const tailwindSize = pxToLayoutSize(settings, size);

  // If we found a matching Tailwind class, use it
  if (!tailwindSize.startsWith("[")) {
    return `${prefix}-${tailwindSize}`;
  }

  // No matching class or rounding disabled, use arbitrary value
  const sizeFixed = numberToFixedString(size);
  if (sizeFixed === "0") {
    return `${prefix}-0`;
  } else {
    return `${prefix}-[${sizeFixed}px]`;
  }
};

export const tailwindSizePartial = (
  settings: TailwindSettings,
  node: NormalizedNode,
): { width: string; height: string; constraints: string } => {
  const size = nodeSize(node);
  const nodeParent = node.parent;
  const fillsContainingBlock =
    node.isResponsiveVariant ||
    nodeParent?.layoutMode === "GRID" ||
    commonIsAbsolutePosition(node);

  let w = "";
  if (typeof size.width === "number") {
    w = formatTailwindSizeValue(settings, size.width, "w");
  } else if (size.width === null && node.type === "TEXT") {
    w = "w-max";
  } else if (size.width === "fill" && fillsContainingBlock) {
    w = "w-full";
  } else if (size.width === "fill") {
    if (
      nodeParent &&
      "layoutMode" in nodeParent &&
      nodeParent.layoutMode === "HORIZONTAL"
    ) {
      w = "flex-1";
    } else {
      if (node.maxWidth) {
        w = "w-full";
      } else {
        w = "self-stretch";
      }
    }
  }

  let h = "";
  if (typeof size.height === "number") {
    h = formatTailwindSizeValue(settings, size.height, "h");
  } else if (size.height === "fill" && fillsContainingBlock) {
    h = "h-full";
  } else if (size.height === "fill") {
    if (
      nodeParent &&
      "layoutMode" in nodeParent &&
      nodeParent.layoutMode === "VERTICAL"
    ) {
      h = "flex-1";
    } else {
      if (node.maxHeight) {
        h = "h-full";
      } else {
        h = "self-stretch";
      }
    }
  }

  // Handle min/max constraints in tailwind
  const constraints = [];
  const { minWidth, minHeight } = webFlexMinimums(node);
  if (hasFixedFlexMainSize(node)) constraints.push("shrink-0");

  if (node.maxWidth !== undefined && node.maxWidth !== null) {
    constraints.push(formatTailwindSizeValue(settings, node.maxWidth, "max-w"));
  }

  if (minWidth !== undefined) {
    constraints.push(formatTailwindSizeValue(settings, minWidth, "min-w"));
  }

  if (node.maxHeight !== undefined && node.maxHeight !== null) {
    constraints.push(
      formatTailwindSizeValue(settings, node.maxHeight, "max-h"),
    );
  }

  if (minHeight !== undefined) {
    constraints.push(formatTailwindSizeValue(settings, minHeight, "min-h"));
  }

  const absolute = webAbsoluteLayout(node);
  if (absolute?.width)
    w = absolute.width === "auto" ? "w-auto" : `w-[${absolute.width}]`;
  if (absolute?.height)
    h = absolute.height === "auto" ? "h-auto" : `h-[${absolute.height}]`;

  // Technically size exists since Tailwind 3.4 (December 2023), but to avoid confusion, restrict to 4,
  if (settings.useTailwind4 && w.startsWith("w-") && h.startsWith("h-")) {
    const wValue = w.substring(2);
    const hValue = h.substring(2);
    if (wValue === hValue) {
      w = `size-${wValue}`;
      h = "";
    }
  }

  return {
    width: w,
    height: h,
    constraints: constraints.join(" "),
  };
};
