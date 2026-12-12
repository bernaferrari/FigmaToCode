import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";
import { nodeSize } from "./nodeWidthHeight";

export function boundedFillPlan(
  parent: NormalizedFrame,
  children: readonly NormalizedNode[],
) {
  if (
    parent.layoutWrap === "WRAP" ||
    (parent.parent &&
      "layoutMode" in parent.parent &&
      parent.parent.layoutMode === "GRID") ||
    (parent.layoutMode !== "HORIZONTAL" && parent.layoutMode !== "VERTICAL")
  )
    return;
  const horizontal = parent.layoutMode === "HORIZONTAL";
  const axis = horizontal ? "width" : "height";
  const min = horizontal ? "minWidth" : "minHeight";
  const max = horizontal ? "maxWidth" : "maxHeight";
  if (
    (horizontal
      ? parent.layoutSizingHorizontal
      : parent.layoutSizingVertical) === "HUG"
  )
    return;
  const distributed = parent.primaryAxisAlignItems?.startsWith("SPACE_");
  const spacing = distributed ? 0 : (parent.itemSpacing ?? 0);

  const entries = children.map((node) => ({
    node,
    size: nodeSize(node)[axis],
  }));
  const fill = entries
    .filter(({ size }) => size === "fill")
    .map(({ node }) => {
      const minimum = node[min] ?? 0;
      return {
        node,
        min: minimum,
        max: node[max] == null ? null : Math.max(minimum, node[max]),
      };
    });
  // A single Fill child has no siblings to redistribute its unused space to.
  if (
    fill.length < 2 ||
    !fill.some((slot) => slot.min > 0 || slot.max != null) ||
    entries.some(({ size }) => size === null)
  )
    return;
  const reserved = entries.reduce(
    (sum, { node, size }) =>
      typeof size === "number"
        ? sum + Math.min(Math.max(size, node[min] ?? 0), node[max] ?? Infinity)
        : sum,
    spacing * Math.max(0, entries.length - 1),
  );
  const padding = horizontal
    ? (parent.paddingLeft ?? 0) + (parent.paddingRight ?? 0)
    : (parent.paddingTop ?? 0) + (parent.paddingBottom ?? 0);
  return {
    axis,
    horizontal,
    reserved,
    padding,
    fill,
    fallback: Math.max(0, parent[axis] - padding),
  };
}
