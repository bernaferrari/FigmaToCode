import { getVisibleNodes } from "../common/nodeVisibility";
import {
  explicitRowsForGridFlow,
  hasAutomaticGridPlacement,
} from "../common/gridFlow";
import { nativeNodeSize } from "../common/nodeWidthHeight";
import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";
import {
  generateWidgetCode,
  numberToFixedString,
} from "../common/numToAutoFixed";

export const gridImport =
  "import 'package:flutter_layout_grid/flutter_layout_grid.dart';";
export const gridDependency = "flutter_layout_grid: ^2.0.8";

export const flutterAutomaticGrid = `Widget figmaAutomaticGrid({
  required List<TrackSize> columnSizes,
  required List<TrackSize> rowSizes,
  required double columnGap,
  required double rowGap,
  required List<Widget> children,
  bool reversePaintOrder = false,
}) {
  final columns = columnSizes.length;
  if (columns == 0 || (children.isEmpty && rowSizes.isEmpty)) {
    return const SizedBox.shrink();
  }
  final occupied = <int>{};
  final placements = <Widget>[];
  var cursor = 0;
  var rowCount = rowSizes.length;
  for (final child in children) {
    final placement = child is GridPlacement ? child : GridPlacement(child: child);
    final width = placement.columnSpan.clamp(1, columns).toInt();
    final height = placement.rowSpan;
    while (true) {
      final column = cursor % columns;
      if (column + width > columns) {
        cursor += columns - column;
        continue;
      }
      final area = [
        for (var y = 0; y < height; y++)
          for (var x = 0; x < width; x++) cursor + y * columns + x,
      ];
      if (area.any(occupied.contains)) {
        cursor++;
        continue;
      }
      occupied.addAll(area);
      final row = cursor ~/ columns;
      if (row + height > rowCount) rowCount = row + height;
      placements.add(GridPlacement(
        key: placement.key,
        rowStart: row,
        columnStart: column,
        rowSpan: height,
        columnSpan: width,
        child: placement.child,
      ));
      break;
    }
  }
  return LayoutGrid(
    gridFit: GridFit.passthrough,
    textDirection: TextDirection.ltr,
    columnSizes: columnSizes,
    rowSizes: [...rowSizes, for (var i = rowSizes.length; i < rowCount; i++) auto],
    columnGap: columnGap,
    rowGap: rowGap,
    children: reversePaintOrder ? placements.reversed.toList() : placements,
  );
}`;

function tracks(sizes: GridTrackSize[]) {
  return (
    "[" +
    sizes
      .map(({ type, value }) =>
        type === "HUG"
          ? "auto"
          : type === "FIXED"
            ? `${numberToFixedString(value ?? 0)}.px`
            : `${value ?? 1}.fr`,
      )
      .join(", ") +
    "]"
  );
}

export function flutterGrid(
  node: NormalizedFrame,
  grid: NonNullable<NormalizedNode["grid"]>,
  render: (child: NormalizedNode) => string,
) {
  const layers = getVisibleNodes(node.children);
  const allCells = layers.every((child) => child.gridCell);
  const grows =
    hasAutomaticGridPlacement(grid) &&
    grid.gridAutoTracks === "ROWS" &&
    allCells;
  const automatic =
    hasAutomaticGridPlacement(grid) &&
    allCells &&
    (grows || !node.itemReverseZIndex);
  if (node.itemReverseZIndex && !grows) layers.reverse();
  const firstCell = layers.findIndex((child) => child.gridCell);
  const lastCell = layers.reduce(
    (last, child, i) => (child.gridCell ? i : last),
    -1,
  );
  const placements: string[] = [];
  const behind: string[] = [];
  const above: string[] = [];
  for (const [index, child] of layers.entries()) {
    const cell = child.gridCell;
    if (!cell) {
      const overlay: NormalizedNode & { layoutPositioning: "ABSOLUTE" } = {
        ...child,
        layoutPositioning: "ABSOLUTE",
      };
      const widget = render(overlay);
      if (!widget) continue;
      if (index < firstCell) behind.push(widget);
      else if (index > lastCell) above.push(widget);
      else {
        // A Stack with only positioned children contributes zero to intrinsic track sizes.
        placements.push(
          generateWidgetCode("GridPlacement", {
            rowStart: 0,
            columnStart: 0,
            rowSpan: grid.gridRowSizes.length,
            columnSpan: grid.gridColumnSizes.length,
            child: generateWidgetCode("Stack", {
              clipBehavior: "Clip.none",
              children: [widget],
            }),
          }),
        );
      }
      continue;
    }
    const widget = render(child);
    if (!widget) continue;
    const axis = { AUTO: -1, MIN: -1, CENTER: 0, MAX: 1 };
    const alignment = `Alignment(${axis[cell.gridChildHorizontalAlign]}, ${axis[cell.gridChildVerticalAlign]})`;
    const size = nativeNodeSize(child);
    const fixedWidth = typeof size.width === "number";
    const fixedHeight = typeof size.height === "number";
    // A fixed layer may overhang its grid area on either axis.
    const aligned =
      fixedWidth || fixedHeight
        ? generateWidgetCode("OverflowBox", {
            alignment,
            maxWidth: fixedWidth ? "double.infinity" : "",
            maxHeight: fixedHeight ? "double.infinity" : "",
            child: widget,
          })
        : generateWidgetCode("Align", { alignment, child: widget });
    placements.push(
      generateWidgetCode("GridPlacement", {
        columnStart: automatic ? "" : cell.gridColumnAnchorIndex,
        rowStart: automatic ? "" : cell.gridRowAnchorIndex,
        columnSpan: cell.gridColumnSpan,
        rowSpan: cell.gridRowSpan,
        child: aligned,
      }),
    );
  }
  const layout = generateWidgetCode(
    grows ? "figmaAutomaticGrid" : "LayoutGrid",
    {
      gridFit: grows ? "" : "GridFit.passthrough",
      // Figma indexes columns from the physical left edge. Text still inherits its own direction.
      textDirection: grows ? "" : "TextDirection.ltr",
      columnSizes: tracks(grid.gridColumnSizes),
      rowSizes: tracks(
        grows ? explicitRowsForGridFlow(grid) : grid.gridRowSizes,
      ),
      columnGap: grid.gridColumnGap,
      rowGap: grid.gridRowGap,
      reversePaintOrder: grows && node.itemReverseZIndex ? "true" : "",
      children: placements,
    },
  );
  const widget =
    !behind.length && !above.length
      ? layout
      : generateWidgetCode("Stack", {
          fit: "StackFit.passthrough",
          clipBehavior: "Clip.none",
          children: [...behind, layout, ...above],
        });
  return {
    widget: allCells
      ? widget
      : generateWidgetCode("LayoutBuilder", {
          builder: `(context, gridBounds) => ${widget}`,
        }),
    grows,
  };
}
