import type { NormalizedNode } from "../normalizedNode";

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

export function webGridStyles(node: NormalizedNode): Record<string, string> {
  const styles: Record<string, string> = {};
  const grid = node.grid;
  if (node.layoutMode === "GRID" && grid) {
    styles.display = "grid";
    styles["grid-template-columns"] = trackList(grid.gridColumnSizes);
    styles["grid-template-rows"] = trackList(grid.gridRowSizes);
    styles["column-gap"] = `${grid.gridColumnGap}px`;
    styles["row-gap"] = `${grid.gridRowGap}px`;
  }
  const cell = node.gridCell;
  if (node.parent?.layoutMode === "GRID" && cell) {
    styles["grid-row"] =
      `${cell.gridRowAnchorIndex + 1} / span ${cell.gridRowSpan}`;
    styles["grid-column"] =
      `${cell.gridColumnAnchorIndex + 1} / span ${cell.gridColumnSpan}`;
    styles["justify-self"] = alignment[cell.gridChildHorizontalAlign];
    styles["align-self"] = alignment[cell.gridChildVerticalAlign];
  }
  return styles;
}
