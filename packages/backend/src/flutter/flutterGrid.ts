import { getVisibleNodes } from "../common/nodeVisibility";
import { nativeNodeSize } from "../common/nodeWidthHeight";
import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";
import {
  generateWidgetCode,
  numberToFixedString,
} from "../common/numToAutoFixed";

export const gridImport =
  "import 'package:flutter_layout_grid/flutter_layout_grid.dart';";
export const gridDependency = "flutter_layout_grid: ^2.0.8";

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
  if (node.itemReverseZIndex) layers.reverse();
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
        x: child.x - (node.paddingLeft ?? 0),
        y: child.y - (node.paddingTop ?? 0),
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
        columnStart: cell.gridColumnAnchorIndex,
        rowStart: cell.gridRowAnchorIndex,
        columnSpan: cell.gridColumnSpan,
        rowSpan: cell.gridRowSpan,
        child: aligned,
      }),
    );
  }
  const layout = generateWidgetCode("LayoutGrid", {
    gridFit: "GridFit.passthrough",
    // Figma indexes columns from the physical left edge. Text still inherits its own direction.
    textDirection: "TextDirection.ltr",
    columnSizes: tracks(grid.gridColumnSizes),
    rowSizes: tracks(grid.gridRowSizes),
    columnGap: grid.gridColumnGap,
    rowGap: grid.gridRowGap,
    children: placements,
  });
  if (!behind.length && !above.length) return layout;
  return generateWidgetCode("Stack", {
    fit: "StackFit.passthrough",
    clipBehavior: "Clip.none",
    children: [...behind, layout, ...above],
  });
}
