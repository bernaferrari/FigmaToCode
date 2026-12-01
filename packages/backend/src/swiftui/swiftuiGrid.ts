import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";
import { numberToFixedString as num } from "../common/numToAutoFixed";
import { indentString } from "../common/indentString";

function tracks(sizes: GridTrackSize[]) {
  return (
    "[" +
    sizes
      .map(({ type, value }) =>
        type === "HUG"
          ? ".hug"
          : type === "FIXED"
            ? `.fixed(${num(value ?? 0)})`
            : `.flex(${num(value ?? 1)})`,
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
  for (const child of node.children) {
    const cell = child.gridCell;
    const view = render(
      cell || !("layoutPositioning" in child)
        ? child
        : { ...child, layoutPositioning: "AUTO" },
    );
    if (!view) continue;
    children.push(view);
    const anchor = { AUTO: 0, MIN: 0, CENTER: 0.5, MAX: 1 };
    cells.push(
      cell
        ? `.init(columns: ${cell.gridColumnAnchorIndex}..<${cell.gridColumnAnchorIndex + cell.gridColumnSpan}, rows: ${cell.gridRowAnchorIndex}..<${cell.gridRowAnchorIndex + cell.gridRowSpan}, anchor: UnitPoint(x: ${anchor[cell.gridChildHorizontalAlign]}, y: ${anchor[cell.gridChildVerticalAlign]}))`
        : `.init(offset: CGPoint(x: ${num(child.x - (node.paddingLeft ?? 0))}, y: ${num(child.y - (node.paddingTop ?? 0))}))`,
    );
  }
  return `FigmaGridLayout(columns: ${tracks(grid.gridColumnSizes)}, rows: ${tracks(grid.gridRowSizes)}, columnGap: ${num(grid.gridColumnGap)}, rowGap: ${num(grid.gridRowGap)}, cells: [${cells.join(",\n")}]) {\n${indentString(children.join("\n"))}\n}`;
}

// Measure rows after resolving columns so wrapped text contributes its actual height.
export const swiftGridLayoutSource = `struct FigmaGridLayout: Layout {
  enum Track { case fixed(CGFloat), flex(CGFloat), hug }
  struct Cell {
    var columns = 0..<1
    var rows = 0..<1
    var anchor = UnitPoint.topLeading
    var offset: CGPoint? = nil
  }
  let columns: [Track], rows: [Track]
  let columnGap: CGFloat, rowGap: CGFloat
  let cells: [Cell]

  private func extent(_ lengths: ArraySlice<CGFloat>, gap: CGFloat) -> CGFloat {
    lengths.reduce(0, +) + CGFloat(max(0, lengths.count - 1)) * gap
  }

  private func sizes(_ tracks: [Track], gap: CGFloat, available: CGFloat?,
                     ranges: [Range<Int>], measure: (Int) -> CGFloat) -> [CGFloat] {
    var lengths = tracks.map { track -> CGFloat in
      if case let .fixed(value) = track { return value }
      return 0
    }
    let bounded = available?.isFinite == true
    for i in ranges.indices.sorted(by: { ranges[$0].count < ranges[$1].count }) where cells[i].offset == nil {
      let span = ranges[i]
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

  private func resolve(_ proposal: ProposedViewSize, _ views: Subviews) -> ([CGFloat], [CGFloat]) {
    let widths = sizes(columns, gap: columnGap, available: proposal.width, ranges: cells.map { $0.columns }) {
      views[$0].sizeThatFits(.unspecified).width
    }
    let heights = sizes(rows, gap: rowGap, available: proposal.height, ranges: cells.map { $0.rows }) { i in
      let width = extent(widths[cells[i].columns], gap: columnGap)
      return views[i].sizeThatFits(.init(width: width, height: nil)).height
    }
    return (widths, heights)
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let (widths, heights) = resolve(proposal, subviews)
    return CGSize(width: extent(widths[...], gap: columnGap), height: extent(heights[...], gap: rowGap))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let (widths, heights) = resolve(.init(bounds.size), subviews)
    for (i, cell) in cells.enumerated() {
      if let offset = cell.offset {
        subviews[i].place(at: CGPoint(x: bounds.minX + offset.x, y: bounds.minY + offset.y), anchor: .topLeading, proposal: .unspecified)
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
