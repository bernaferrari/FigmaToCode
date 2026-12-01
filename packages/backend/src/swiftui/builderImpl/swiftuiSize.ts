import type { SizeValue } from "types";
import type { NormalizedNode } from "../../normalizedNode";
import { nativeNodeSize } from "../../common/nodeWidthHeight";
import { numberToFixedString } from "../../common/numToAutoFixed";

export function swiftuiSize(node: NormalizedNode) {
  const { width, height } = nativeNodeSize(node);
  const fixed: string[] = [];
  const flexible: string[] = [];
  function dimension(
    axis: "width" | "height",
    value: SizeValue,
    min: number | null,
    max: number | null,
  ) {
    if (typeof value === "number") {
      // An outer flexible frame cannot resize an inner fixed frame in SwiftUI.
      const bounded = Math.max(min ?? 0, Math.min(value, max ?? Infinity));
      fixed.push(`${axis}: ${numberToFixedString(bounded)}`);
      return;
    }
    const label = axis === "width" ? "Width" : "Height";
    if (min != null) flexible.push(`min${label}: ${numberToFixedString(min)}`);
    if (max != null) flexible.push(`max${label}: ${numberToFixedString(max)}`);
    else if (value === "fill") flexible.push(`max${label}: .infinity`);
  }
  dimension("width", width, node.minWidth, node.maxWidth);
  dimension("height", height, node.minHeight, node.maxHeight);
  return { fixed, flexible };
}
