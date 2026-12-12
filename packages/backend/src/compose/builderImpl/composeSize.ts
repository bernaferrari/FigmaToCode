import type { NormalizedNode } from "../../normalizedNode";
import { numberToFixedString } from "../../common/numToAutoFixed";

export const composeSize = (node: NormalizedNode): string[] => {
  const modifiers = [
    sizeBounds("width", node.minWidth, node.maxWidth),
    sizeBounds("height", node.minHeight, node.maxHeight),
  ].filter(Boolean);

  if ("width" in node && "height" in node) {
    const width = numberToFixedString(node.width);
    const height = numberToFixedString(node.height);

    const hugWidth =
      node.layoutSizingHorizontal === "HUG" ||
      (node.type === "TEXT" && node.textAutoResize === "WIDTH_AND_HEIGHT");
    const hugHeight =
      node.layoutSizingVertical === "HUG" ||
      (node.type === "TEXT" &&
        (node.textAutoResize === "WIDTH_AND_HEIGHT" ||
          node.textAutoResize === "HEIGHT"));
    const flexColumns =
      node.layoutMode === "GRID" &&
      node.grid?.gridColumnSizes.some((track) => track.type === "FLEX");
    const flexRows =
      node.layoutMode === "GRID" &&
      node.grid?.gridRowSizes.some((track) => track.type === "FLEX");
    // Let a flexible grid use its host's width. A scrolling (unbounded) host falls back to the design size.
    if (
      node.layoutSizingHorizontal === "FILL" ||
      (!node.parent && flexColumns)
    ) {
      modifiers.push("fillMaxWidth()");
      if (flexColumns) modifiers.push(`width(${width}.dp)`);
    } else if (!hugWidth && (node.width >= 0 || flexColumns))
      modifiers.push(`width(${width}.dp)`);
    if (node.layoutSizingVertical === "FILL") {
      modifiers.push("fillMaxHeight()");
      if (flexRows) modifiers.push(`height(${height}.dp)`);
    } else if (!hugHeight && (node.height >= 0 || flexRows))
      modifiers.push(`height(${height}.dp)`);
  }

  return modifiers;
};

// Apply explicit bounds before fixed sizes or fill modifiers so those modifiers
// measure against the constrained range.
function sizeBounds(
  axis: "width" | "height",
  min: number | null | undefined,
  max: number | null | undefined,
): string {
  const args = [
    min == null ? "" : `min = ${numberToFixedString(min)}.dp`,
    max == null ? "" : `max = ${numberToFixedString(max)}.dp`,
  ].filter(Boolean);
  return args.length ? `${axis}In(${args.join(", ")})` : "";
}
