import { indentString } from "../common/indentString";
import { numberToFixedString as num } from "../common/numToAutoFixed";
import { nativeNodeSize } from "../common/nodeWidthHeight";
import { getVisibleNodes } from "../common/nodeVisibility";
import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";
import { composePadding } from "./builderImpl/composePadding";
import { composeContainerModifier } from "./composeContainer";
import { composeLayout } from "./composeLayout";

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
  const x = { MIN: "Left", MAX: "Right", AUTO: "Left", CENTER: "Center" }[
    cell.gridChildHorizontalAlign
  ];
  const y = { MIN: "Top", MAX: "Bottom", AUTO: "Top", CENTER: "Center" }[
    cell.gridChildVerticalAlign
  ];
  const alignment =
    x !== "Center"
      ? `AbsoluteAlignment.${y}${x}`
      : y === "Center"
        ? "Alignment.Center"
        : `Alignment.${y}Center`;

  // Grid measures within the cell. Keep fixed layers at their Figma size even when they overhang.
  const { width, height } = nativeNodeSize(child);
  let overflow = "";
  if (typeof width === "number" && typeof height === "number")
    overflow = `.wrapContentSize(${alignment}, unbounded = true)`;
  else if (typeof width === "number") {
    const horizontal =
      x === "Center"
        ? "Alignment.CenterHorizontally"
        : `AbsoluteAlignment.${x}`;
    overflow = `.wrapContentWidth(${horizontal}, unbounded = true)`;
  } else if (typeof height === "number") {
    const vertical =
      y === "Center" ? "Alignment.CenterVertically" : `Alignment.${y}`;
    overflow = `.wrapContentHeight(${vertical}, unbounded = true)`;
  }
  return { alignment, overflow };
}

export function composeGrid(
  node: NormalizedFrame,
  grid: NonNullable<NormalizedNode["grid"]>,
  render: (child: NormalizedNode) => string,
): string {
  const config = [
    ...grid.gridColumnSizes.map((size) => track("column", size)),
    ...grid.gridRowSizes.map((size) => track("row", size)),
    `gap(row = ${num(grid.gridRowGap)}.dp, column = ${num(grid.gridColumnGap)}.dp)`,
  ].join("\n");
  const children: string[] = [];
  const layers = getVisibleNodes(node.children);
  for (const [index, child] of layers.entries()) {
    let view = render(child);
    if (!view) continue;
    const cell = child.gridCell;
    const row = 1 + (cell?.gridRowAnchorIndex ?? 0);
    const column = 1 + (cell?.gridColumnAnchorIndex ?? 0);
    const rowSpan = cell?.gridRowSpan ?? grid.gridRowSizes.length;
    const columnSpan = cell?.gridColumnSpan ?? grid.gridColumnSizes.length;
    const args = [`row = ${row}`, `column = ${column}`];
    if (rowSpan > 1) args.push(`rowSpan = ${rowSpan}`);
    if (columnSpan > 1) args.push(`columnSpan = ${columnSpan}`);
    const placement = cell && cellPlacement(child, cell);
    args.push(
      `alignment = ${placement?.alignment ?? "AbsoluteAlignment.TopLeft"}`,
    );
    let modifier = `Modifier.gridItem(${args.join(", ")})`;
    // Compose places grid items in row-major order. Figma paints siblings in layer order.
    if (layers.length > 1) {
      const rank = node.itemReverseZIndex ? layers.length - 1 - index : index;
      modifier += `.zIndex(${rank}f)`;
    }
    let contentAlignment: string | undefined;
    if (placement) {
      // Grid adds a spanning child's intrinsic size to the track bases before dividing free space.
      // Fill the allocated span during layout and contribute zero when Grid probes an unbounded axis.
      const fillWidth = spansFlex(grid.gridColumnSizes, column, columnSpan);
      const fillHeight = spansFlex(grid.gridRowSizes, row, rowSpan);
      if (fillWidth) modifier += ".fillMaxWidth().width(0.dp)";
      if (fillHeight) modifier += ".fillMaxHeight().height(0.dp)";
      if (fillWidth || fillHeight) contentAlignment = placement.alignment;
      modifier += placement.overflow;
    } else {
      // Keep the overlay in sibling paint order. matchParentSize excludes it from intrinsic track sizing.
      const x = num(child.x - (node.paddingLeft ?? 0));
      const y = num(child.y - (node.paddingTop ?? 0));
      view = composeLayout("Box", view, {
        modifier: `Modifier.matchParentSize().wrapContentSize(AbsoluteAlignment.TopLeft, unbounded = true).absoluteOffset(x = ${x}.dp, y = ${y}.dp)`,
      });
      modifier += ".fillMaxSize()";
    }
    children.push(
      composeLayout("Box", view, {
        modifier,
        ...(contentAlignment && { contentAlignment }),
      }),
    );
  }
  const modifier = [
    composeContainerModifier(node) || "Modifier",
    composePadding(node),
  ]
    .filter(Boolean)
    .join(".");
  return (
    "@OptIn(ExperimentalGridApi::class)\n" +
    composeLayout("Grid", children.join("\n"), {
      modifier,
      config: `{\n${indentString(config, 4)}\n}`,
    })
  );
}
