import { indentString } from "../common/indentString";
import { numberToFixedString as num } from "../common/numToAutoFixed";
import { nativeNodeSize } from "../common/nodeWidthHeight";
import { getVisibleNodes } from "../common/nodeVisibility";
import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";
import { composePadding } from "./builderImpl/composePadding";
import { composeContainerModifiers } from "./composeContainer";
import { gridOverlayPlacement } from "../common/freeformLayout";
import { composePlacedChild } from "./composeFreeform";
import { composeAbsoluteOffset } from "./composeDefaultBuilder";
import { composeLayout, composeModifier } from "./composeLayout";
import { composePhysicalAlignment } from "./builderImpl/composeAutoLayout";
import {
  explicitRowsForGridFlow,
  hasAutomaticGridPlacement,
} from "../common/gridFlow";

function track(axis: "column" | "row", { type, value }: GridTrackSize) {
  if (type === "FIXED") return `${axis}(${num(value ?? 0)}.dp)`;
  if (type === "HUG") return `${axis}(GridTrackSize.Auto)`;
  return `${axis}(minmax(0.dp, ${value ?? 1}.fr))`;
}

function spansFlex(tracks: GridTrackSize[], start: number, span: number) {
  return (
    span > 1 &&
    tracks
      .slice(start - 1, start - 1 + span)
      .some((size) => size.type === "FLEX")
  );
}

function cellPlacement(
  child: NormalizedNode,
  cell: NonNullable<NormalizedNode["gridCell"]>,
) {
  const x = (
    { MIN: "Left", MAX: "Right", AUTO: "Left", CENTER: "Center" } as const
  )[cell.gridChildHorizontalAlign];
  const y = (
    { MIN: "Top", MAX: "Bottom", AUTO: "Top", CENTER: "Center" } as const
  )[cell.gridChildVerticalAlign];
  const alignment = composePhysicalAlignment(x, y);

  // Grid measures within the cell. Keep fixed layers at their Figma size even when they overhang.
  const { width, height } = nativeNodeSize(child);
  let overflow = "";
  if (typeof width === "number" && typeof height === "number")
    overflow = `wrapContentSize(${alignment}, unbounded = true)`;
  else if (typeof width === "number") {
    const horizontal =
      x === "Center"
        ? "Alignment.CenterHorizontally"
        : `AbsoluteAlignment.${x}`;
    overflow = `wrapContentWidth(${horizontal}, unbounded = true)`;
  } else if (typeof height === "number") {
    const vertical =
      y === "Center" ? "Alignment.CenterVertically" : `Alignment.${y}`;
    overflow = `wrapContentHeight(${vertical}, unbounded = true)`;
  }
  return { alignment, overflow };
}

export function composeGrid(
  node: NormalizedFrame,
  grid: NonNullable<NormalizedNode["grid"]>,
  render: (child: NormalizedNode) => string,
): string {
  const layers = getVisibleNodes(node.children);
  // Grid overlays occupy an explicit area, so mixing them into auto-flow would
  // reserve cells. Keep authored placement for those grids.
  const automatic =
    hasAutomaticGridPlacement(grid) && layers.every((child) => child.gridCell);
  let needsFrameBounds = false;
  const rows = automatic ? explicitRowsForGridFlow(grid) : grid.gridRowSizes;
  const config = [
    ...grid.gridColumnSizes.map((size) => track("column", size)),
    ...rows.map((size) => track("row", size)),
    `gap(row = ${num(grid.gridRowGap)}.dp, column = ${num(grid.gridColumnGap)}.dp)`,
  ].join("\n");
  const children: string[] = [];
  for (const [index, child] of layers.entries()) {
    const cell = child.gridCell;
    const overlay = cell ? undefined : gridOverlayPlacement(child, node);
    const responsive =
      overlay &&
      [overlay.x, overlay.y].some(
        (axis) => axis.size || axis.origin.fraction || axis.anchor,
      );
    const view = responsive
      ? composePlacedChild(child, overlay, render, true)
      : render(child);
    if (!view) continue;
    const row = 1 + (cell?.gridRowAnchorIndex ?? 0);
    const column = 1 + (cell?.gridColumnAnchorIndex ?? 0);
    const rowSpan = cell?.gridRowSpan ?? grid.gridRowSizes.length;
    const columnSpan = cell?.gridColumnSpan ?? grid.gridColumnSizes.length;
    const args = automatic ? [] : [`row = ${row}`, `column = ${column}`];
    if (rowSpan > 1) args.push(`rowSpan = ${rowSpan}`);
    if (columnSpan > 1) args.push(`columnSpan = ${columnSpan}`);
    const placement = cell && cellPlacement(child, cell);
    args.push(
      `alignment = ${placement?.alignment ?? "AbsoluteAlignment.TopLeft"}`,
    );
    const modifiers = [`gridItem(${args.join(", ")})`];
    // Compose places grid items in row-major order. Figma paints siblings in layer order.
    if (layers.length > 1) {
      const rank = node.itemReverseZIndex ? layers.length - 1 - index : index;
      modifiers.push(`zIndex(${rank}f)`);
    }
    let contentAlignment: string | undefined;
    if (placement) {
      // Grid adds a spanning child's intrinsic size to the track bases before dividing free space.
      // Fill the allocated span during layout and contribute zero when Grid probes an unbounded axis.
      const fillWidth = spansFlex(grid.gridColumnSizes, column, columnSpan);
      const fillHeight = spansFlex(grid.gridRowSizes, row, rowSpan);
      if (fillWidth) modifiers.push("fillMaxWidth()", "width(0.dp)");
      if (fillHeight) modifiers.push("fillMaxHeight()", "height(0.dp)");
      if (fillWidth || fillHeight) contentAlignment = placement.alignment;
      if (placement.overflow) modifiers.push(placement.overflow);
    } else {
      // Keep the overlay in sibling paint order. matchParentSize excludes it from intrinsic track sizing.
      modifiers.push("fillMaxSize()");
    }
    needsFrameBounds ||= Boolean(responsive);
    const content =
      overlay && !responsive
        ? composeLayout("Box", view, {
            modifier: composeModifier([
              "matchParentSize()",
              ...composeAbsoluteOffset(
                child,
                overlay.x.origin.offset,
                overlay.y.origin.offset,
              ),
            ]),
          })
        : view;
    children.push(
      composeLayout("Box", content, {
        modifier: composeModifier(modifiers),
        ...(contentAlignment && { contentAlignment }),
      }),
    );
  }
  const modifiers = composeContainerModifiers(node);
  const padding = composePadding(node);
  if (padding) modifiers.push(padding);
  const modifier = composeModifier(modifiers);
  const content =
    "@OptIn(ExperimentalGridApi::class)\n" +
    composeLayout("Grid", children.join("\n"), {
      modifier: needsFrameBounds ? "Modifier" : modifier,
      config: `{\n${indentString(config, 4)}\n}`,
    });
  return needsFrameBounds
    ? composeLayout(
        "BoxWithConstraints",
        `val gridConstraints = constraints\n${content}`,
        {
          modifier,
          propagateMinConstraints: "true",
        },
      )
    : content;
}
