import {
  gridOverlayPlacement,
  stretchFreeformChild,
} from "../common/freeformLayout";
import { swiftPlacement } from "./swiftuiFreeform";
import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";
import { numberToFixedString as num } from "../common/numToAutoFixed";
import { indentString } from "../common/indentString";
import {
  explicitRowsForGridFlow,
  hasAutomaticGridPlacement,
} from "../common/gridFlow";

function tracks(sizes: GridTrackSize[]) {
  return (
    "[" +
    sizes
      .map(({ type, value }) =>
        type === "HUG"
          ? ".hug"
          : type === "FIXED"
            ? `.fixed(${num(value ?? 0)})`
            : `.flex(${value ?? 1})`,
      )
      .join(", ") +
    "]"
  );
}

export function swiftuiGrid(
  node: NormalizedFrame,
  grid: NonNullable<NormalizedNode["grid"]>,
  render: (n: NormalizedNode) => string,
) {
  const children: string[] = [];
  const cells: string[] = [];
  const automatic =
    grid.gridColumnSizes.length > 0 && hasAutomaticGridPlacement(grid);
  let hasOverlays = false;
  for (const child of node.children) {
    const cell = child.gridCell;
    const placement = cell ? undefined : gridOverlayPlacement(child, node);
    const unpositioned =
      !cell && "layoutPositioning" in child
        ? { ...child, layoutPositioning: "AUTO" as const }
        : child;
    const view = render(
      placement ? stretchFreeformChild(unpositioned, placement) : child,
    );
    if (!view) continue;
    children.push(view);
    hasOverlays ||= Boolean(placement);
    const anchor = { AUTO: 0, MIN: 0, CENTER: 0.5, MAX: 1 };
    cells.push(
      placement
        ? `.init(overlay: ${swiftPlacement(placement)})`
        : cell
          ? `.init(columns: ${cell.gridColumnAnchorIndex}..<${cell.gridColumnAnchorIndex + cell.gridColumnSpan}, rows: ${cell.gridRowAnchorIndex}..<${cell.gridRowAnchorIndex + cell.gridRowSpan}, anchor: UnitPoint(x: ${anchor[cell.gridChildHorizontalAlign]}, y: ${anchor[cell.gridChildVerticalAlign]}))`
          : ".init()",
    );
  }
  const rows = automatic ? explicitRowsForGridFlow(grid) : grid.gridRowSizes;
  const fill = hasOverlays
    ? `, expandWidth: ${node.layoutSizingHorizontal !== "HUG"}, expandHeight: ${node.layoutSizingVertical !== "HUG"}`
    : "";
  return `FigmaGridLayout(columns: ${tracks(grid.gridColumnSizes)}, rows: ${tracks(rows)}, columnGap: ${num(grid.gridColumnGap)}, rowGap: ${num(grid.gridRowGap)}, cells: [${cells.join(",\n")}]${automatic ? ", automatic: true" : ""}${fill}) {\n${indentString(children.join("\n"))}\n}`;
}

// Measure rows after resolving columns so wrapped text contributes its actual height.
export const swiftGridLayoutSource = `struct FigmaGridLayout: Layout {
  enum Track { case fixed(CGFloat), flex(CGFloat), hug }
  struct Cell {
    var columns = 0..<1
    var rows = 0..<1
    var anchor = UnitPoint.topLeading
    var overlay: FigmaPlacement? = nil
  }
  let columns: [Track], rows: [Track]
  let columnGap: CGFloat, rowGap: CGFloat
  let cells: [Cell]
  var automatic = false
  var expandWidth = false, expandHeight = false

  private func placements(count: Int) -> [Cell] {
    guard automatic else { return Array(cells.prefix(count)) }
    let columnCount = columns.count
    var occupied: Set<Int> = []
    var row = 0, column = 0
    return (0..<count).map { index in
      var cell = index < cells.count ? cells[index] : Cell()
      guard cell.overlay == nil else { return cell }
      let width = min(columnCount, cell.columns.count)
      let height = cell.rows.count
      while true {
        if column + width > columnCount {
          row += 1
          column = 0
        }
        let columns = column..<(column + width)
        let rows = row..<(row + height)
        let area = rows.flatMap { row in columns.map { row * columnCount + $0 } }
        if occupied.isDisjoint(with: area) {
          occupied.formUnion(area)
          cell.columns = columns
          cell.rows = rows
          return cell
        }
        column += 1
      }
    }
  }

  private func extent(_ lengths: ArraySlice<CGFloat>, gap: CGFloat) -> CGFloat {
    lengths.reduce(0, +) + CGFloat(max(0, lengths.count - 1)) * gap
  }

  private func sizes(_ tracks: [Track], gap: CGFloat, available: CGFloat?,
                     cells: [Cell], axis: KeyPath<Cell, Range<Int>>,
                     measure: (Int) -> CGFloat) -> [CGFloat] {
    var lengths = tracks.map { track -> CGFloat in
      if case let .fixed(value) = track { return value }
      return 0
    }
    let bounded = available?.isFinite == true
    for i in cells.indices.sorted(by: { cells[$0][keyPath: axis].count < cells[$1][keyPath: axis].count }) where cells[i].overlay == nil {
      let span = cells[i][keyPath: axis]
      let growing = span.filter { index in
        switch tracks[index] {
        case .fixed: return false
        case .flex: return !bounded
        case .hug: return true
        }
      }
      guard !growing.isEmpty else { continue }
      if bounded && span.contains(where: { if case .flex = tracks[$0] { return true }; return false }) { continue }
      let deficit = max(0, measure(i) - extent(lengths[span], gap: gap))
      for index in growing { lengths[index] += deficit / CGFloat(growing.count) }
    }
    if bounded, let available {
      let free = max(0, available - extent(lengths[...], gap: gap))
      let weights = tracks.map { track -> CGFloat in
        if case let .flex(weight) = track { return weight }
        return 0
      }
      let total = weights.reduce(0, +)
      if total > 0 {
        for i in tracks.indices { lengths[i] += free * weights[i] / total }
      }
    }
    return lengths
  }

  private func resolve(_ proposal: ProposedViewSize, _ views: Subviews) -> ([CGFloat], [CGFloat], [Cell]) {
    let cells = placements(count: views.count)
    let lastRow = cells.lazy.filter { $0.overlay == nil }.map { $0.rows.upperBound }.max() ?? 0
    let rowTracks = rows + Array(repeating: Track.hug, count: max(0, lastRow - rows.count))
    let widths = sizes(columns, gap: columnGap, available: proposal.width, cells: cells, axis: \\.columns) {
      views[$0].sizeThatFits(.unspecified).width
    }
    let heights = sizes(rowTracks, gap: rowGap, available: proposal.height, cells: cells, axis: \\.rows) { i in
      let width = extent(widths[cells[i].columns], gap: columnGap)
      return views[i].sizeThatFits(.init(width: width, height: nil)).height
    }
    return (widths, heights, cells)
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let (widths, heights, _) = resolve(proposal, subviews)
    let width = proposal.width.flatMap { $0.isFinite ? $0 : nil }
    let height = proposal.height.flatMap { $0.isFinite ? $0 : nil }
    return CGSize(width: (expandWidth ? width : nil) ?? extent(widths[...], gap: columnGap),
                  height: (expandHeight ? height : nil) ?? extent(heights[...], gap: rowGap))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let (widths, heights, cells) = resolve(.init(bounds.size), subviews)
    for (i, cell) in cells.enumerated() {
      if let overlay = cell.overlay {
        overlay.place(subviews[i], in: bounds)
        continue
      }
      let size = CGSize(width: extent(widths[cell.columns], gap: columnGap), height: extent(heights[cell.rows], gap: rowGap))
      let column = cell.columns.lowerBound, row = cell.rows.lowerBound
      let x = bounds.minX + widths.prefix(column).reduce(0, +) + CGFloat(column) * columnGap
      let y = bounds.minY + heights.prefix(row).reduce(0, +) + CGFloat(row) * rowGap
      subviews[i].place(at: CGPoint(x: x + size.width * cell.anchor.x, y: y + size.height * cell.anchor.y), anchor: cell.anchor, proposal: .init(size))
    }
  }
}`;
