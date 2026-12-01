import type { TailwindSettings } from "types";
import type { NormalizedAutoLayout } from "../../normalizedNode";
import { pxToLayoutSize } from "../conversionTables";
import { commonPadding } from "../../common/commonPadding";

/**
 * https://tailwindcss.com/docs/margin/
 * example: px-2 py-8
 */
export const tailwindPadding = (
  settings: TailwindSettings,
  node: NormalizedAutoLayout,
): string[] => {
  const padding = commonPadding(node);
  if (!padding) {
    return [];
  }

  if ("all" in padding) {
    if (padding.all === 0) {
      return [];
    }
    return [`p-${pxToLayoutSize(settings, padding.all)}`];
  }

  let comp: string[] = [];

  if ("horizontal" in padding) {
    // horizontal and vertical, as the default AutoLayout
    if (padding.horizontal && padding.horizontal !== 0) {
      comp.push(`px-${pxToLayoutSize(settings, padding.horizontal)}`);
    }
    if (padding.vertical && padding.vertical !== 0) {
      comp.push(`py-${pxToLayoutSize(settings, padding.vertical)}`);
    }
    return comp;
  }

  // if left and right exists, verify if they are the same after [pxToLayoutSize] conversion.
  const { left, right, top, bottom } = padding;

  if (left || right) {
    const pl = left ? `pl-${pxToLayoutSize(settings, left)}` : "";
    const pr = right ? `pr-${pxToLayoutSize(settings, right)}` : "";
    comp.push(
      ...(left &&
      right &&
      pxToLayoutSize(settings, left) === pxToLayoutSize(settings, right)
        ? [`px-${pxToLayoutSize(settings, left)}`]
        : [pl, pr]),
    );
  }

  if (top || bottom) {
    const pt = top ? `pt-${pxToLayoutSize(settings, top)}` : "";
    const pb = bottom ? `pb-${pxToLayoutSize(settings, bottom)}` : "";
    comp.push(
      ...(top &&
      bottom &&
      pxToLayoutSize(settings, top) === pxToLayoutSize(settings, bottom)
        ? [`py-${pxToLayoutSize(settings, top)}`]
        : [pt, pb]),
    );
  }

  return comp;
};
