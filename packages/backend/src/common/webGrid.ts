import type { NormalizedNode } from "../normalizedNode";
import { explicitRowsForGridFlow, hasAutomaticGridPlacement } from "./gridFlow";

function trackList(tracks: GridTrackSize[]) {
  return tracks
    .map(({ type, value }) => {
      if (type === "HUG") return "fit-content(100%)";
      if (type === "FIXED") return `${value ?? 0}px`;
      return `minmax(0,${value ?? 1}fr)`;
    })
    .join(" ");
}

const alignment = {
  // Fill items already get explicit 100% sizing. CSS normal would also stretch Hug items.
  AUTO: "start",
  MIN: "start",
  CENTER: "center",
  MAX: "end",
};

// Restore inherited paragraph direction after fixing the grid's physical axes.
export function webTextDirection(node: NormalizedNode): string {
  for (let parent = node.parent; parent; parent = parent.parent)
    if (parent.layoutMode === "GRID" && parent.grid) return ' dir="auto"';
  return "";
}

export function webGridStyles(node: NormalizedNode): Record<string, string> {
  const styles: Record<string, string> = {};
  const grid = node.grid;
  if (node.layoutMode === "GRID" && grid) {
    styles.display = "grid";
    // Figma counts tracks from the physical left edge, including in RTL hosts.
    styles.direction = "ltr";
    styles["grid-template-columns"] = trackList(grid.gridColumnSizes);
    const automatic = hasAutomaticGridPlacement(grid);
    const rows = automatic ? explicitRowsForGridFlow(grid) : grid.gridRowSizes;
    if (rows.length) styles["grid-template-rows"] = trackList(rows);
    if (automatic) styles["grid-auto-flow"] = "row";
    if (grid.gridAutoTracks === "ROWS")
      styles["grid-auto-rows"] = "max-content";
    styles["column-gap"] = `${grid.gridColumnGap}px`;
    styles["row-gap"] = `${grid.gridRowGap}px`;
  }
  const cell = node.gridCell;
  if (node.parent?.layoutMode === "GRID" && cell) {
    const parentGrid = node.parent.grid;
    if (parentGrid && hasAutomaticGridPlacement(parentGrid)) {
      if (cell.gridRowSpan > 1) styles["grid-row"] = `span ${cell.gridRowSpan}`;
      if (cell.gridColumnSpan > 1)
        styles["grid-column"] = `span ${cell.gridColumnSpan}`;
    } else {
      styles["grid-row"] =
        `${cell.gridRowAnchorIndex + 1} / span ${cell.gridRowSpan}`;
      styles["grid-column"] =
        `${cell.gridColumnAnchorIndex + 1} / span ${cell.gridColumnSpan}`;
    }
    styles["justify-self"] = alignment[cell.gridChildHorizontalAlign];
    styles["align-self"] = alignment[cell.gridChildVerticalAlign];
  }
  return styles;
}
