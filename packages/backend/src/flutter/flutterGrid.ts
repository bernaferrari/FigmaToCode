import { splitAutoLayoutLayers } from "../common/autoLayoutLayers";
import { addWarning } from "../common/commonConversionWarnings";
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
          : numberToFixedString(value ?? (type === "FIXED" ? 0 : 1)) +
            (type === "FIXED" ? ".px" : ".fr"),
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
  const placements: string[] = [];
  const { flow, behind, above, interleaved } = splitAutoLayoutLayers(
    node.children,
    node.itemReverseZIndex,
    (child) => !child.gridCell,
  );
  if (interleaved)
    addWarning(
      `Grid "${node.name}" draws interleaved absolute layers above its grid cells in Flutter.`,
    );
  for (const child of flow) {
    const cell = child.gridCell!;
    const widget = render(child);
    if (!widget) continue;
    const axis = { AUTO: -1, MIN: -1, CENTER: 0, MAX: 1 };
    placements.push(
      generateWidgetCode("GridPlacement", {
        columnStart: cell.gridColumnAnchorIndex,
        rowStart: cell.gridRowAnchorIndex,
        columnSpan: cell.gridColumnSpan,
        rowSpan: cell.gridRowSpan,
        child: generateWidgetCode("Align", {
          alignment: `Alignment(${axis[cell.gridChildHorizontalAlign]}, ${axis[cell.gridChildVerticalAlign]})`,
          child: widget,
        }),
      }),
    );
  }
  const layout = generateWidgetCode("LayoutGrid", {
    gridFit: "GridFit.passthrough",
    columnSizes: tracks(grid.gridColumnSizes),
    rowSizes: tracks(grid.gridRowSizes),
    columnGap: grid.gridColumnGap,
    rowGap: grid.gridRowGap,
    children: node.itemReverseZIndex ? placements.reverse() : placements,
  });
  if (!behind.length && !above.length) return layout;
  const renderOverlay = (child: NormalizedNode) =>
    render({
      ...child,
      x: child.x - (node.paddingLeft ?? 0),
      y: child.y - (node.paddingTop ?? 0),
    });
  return generateWidgetCode("Stack", {
    fit: "StackFit.passthrough",
    clipBehavior: "Clip.none",
    children: [
      ...behind.map(renderOverlay),
      layout,
      ...above.map(renderOverlay),
    ].filter(Boolean),
  });
}
