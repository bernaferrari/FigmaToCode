import type { NormalizedNode } from "../normalizedNode";

type Grid = NonNullable<NormalizedNode["grid"]>;

export const hasAutomaticGridPlacement = (grid: Grid) =>
  grid.gridItemsPositioning === "ROW_AUTO_FLOW";

// Keep custom row sizes and any leading HUG rows. Trailing HUG rows can
// be created and removed by the destination layout as its children change.
export function explicitRowsForGridFlow(grid: Grid): GridTrackSize[] {
  if (grid.gridAutoTracks !== "ROWS") return grid.gridRowSizes;
  let end = grid.gridRowSizes.length;
  while (end > 0 && grid.gridRowSizes[end - 1].type === "HUG") end--;
  return grid.gridRowSizes.slice(0, end);
}
