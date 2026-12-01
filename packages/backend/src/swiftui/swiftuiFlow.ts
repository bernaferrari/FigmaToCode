import { isAbsoluteChild } from "../common/autoLayoutLayers";
import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";
import { numberToFixedString as num } from "../common/numToAutoFixed";
import { indentString } from "../common/indentString";

export function needsSwiftFlow(node: NormalizedFrame): boolean {
  return (
    node.layoutWrap === "WRAP" ||
    node.children.some(
      (child) =>
        child.visible !== false &&
        (isAbsoluteChild(child) ||
          (node.layoutMode === "HORIZONTAL"
            ? child.layoutSizingHorizontal
            : child.layoutSizingVertical) === "FILL"),
    )
  );
}

export function swiftFlowChild(
  node: NormalizedNode,
  parent: NormalizedFrame,
  view: string,
): string {
  if (isAbsoluteChild(node)) {
    // The layout's bounds start inside the frame padding. Figma offsets start at its outer edge.
    const x = num(node.x - (parent.paddingLeft ?? 0)),
      y = num(node.y - (parent.paddingTop ?? 0));
    return (
      view +
      `\n  .layoutValue(key: FigmaFlowLayout.Origin.self, value: CGPoint(x: ${x}, y: ${y}))`
    );
  }
  const horizontal = parent.layoutMode === "HORIZONTAL";
  const fillMain =
    (horizontal ? node.layoutSizingHorizontal : node.layoutSizingVertical) ===
    "FILL";
  const fillCross =
    (horizontal ? node.layoutSizingVertical : node.layoutSizingHorizontal) ===
    "FILL";
  if (!fillMain && !fillCross) return view;
  const args: string[] = [];
  if (fillMain) {
    args.push(
      "minimum: " + num((horizontal ? node.minWidth : node.minHeight) ?? 0),
    );
    const max = horizontal ? node.maxWidth : node.maxHeight;
    if (max != null) args.push("maximum: " + num(max));
  }
  if (fillCross) args.push("fillCross: true");
  return (
    view +
    `\n  .layoutValue(key: FigmaFlowLayout.Sizing.self, value: .init(${args.join(", ")}))`
  );
}

export function swiftuiFlow(node: NormalizedFrame, children: string[]): string {
  const horizontal = node.layoutMode === "HORIZONTAL";
  const main =
    {
      MIN: "start",
      CENTER: "center",
      MAX: "end",
      SPACE_BETWEEN: "between",
      SPACE_AROUND: "around",
      SPACE_EVENLY: "evenly",
    }[node.primaryAxisAlignItems] ?? "start";
  const cross =
    { MIN: "start", CENTER: "center", MAX: "end", BASELINE: "start" }[
      node.counterAxisAlignItems
    ] ?? "start";
  const wraps = node.layoutWrap === "WRAP";
  const mainSizing = horizontal
    ? node.layoutSizingHorizontal
    : node.layoutSizingVertical;
  const crossSizing = horizontal
    ? node.layoutSizingVertical
    : node.layoutSizingHorizontal;
  const between = wraps && node.counterAxisAlignContent === "SPACE_BETWEEN";
  const args = [
    "axis: ." + (horizontal ? "horizontal" : "vertical"),
    "wraps: " + wraps,
    "distribution: ." + main,
    "runDistribution: ." + (between ? "between" : cross),
    "itemAlignment: ." +
      (horizontal && node.counterAxisAlignItems === "BASELINE"
        ? "baseline"
        : cross),
    "spacing: " +
      num(
        node.primaryAxisAlignItems?.startsWith("SPACE_")
          ? 0
          : (node.itemSpacing ?? 0),
      ),
    "runSpacing: " +
      num(between ? 0 : (node.counterAxisSpacing ?? node.itemSpacing ?? 0)),
    "hugMain: " + (mainSizing === "HUG"),
    "hugCross: " + (crossSizing === "HUG"),
  ];
  return `FigmaFlowLayout(\n${indentString(args.join(",\n"))}\n) {\n${indentString(children.join("\n"))}\n}`;
}

export const swiftFlowLayoutSource = `struct FigmaFlowLayout: Layout {
  enum Distribution {
    case start, center, end, between, around, evenly

    func offsets(free: CGFloat, count: Int) -> (start: CGFloat, gap: CGFloat) {
      let space = max(0, free), n = CGFloat(max(1, count))
      switch self {
      case .start: return (0, 0)
      case .center: return (space / 2, 0)
      case .end: return (space, 0)
      case .between: return (0, count > 1 ? space / (n - 1) : 0)
      case .around: return (space / (2 * n), space / n)
      case .evenly: return (space / (n + 1), space / (n + 1))
      }
    }
  }
  enum ItemAlignment { case start, center, end, baseline }
  struct Origin: LayoutValueKey { static let defaultValue: CGPoint? = nil }
  struct Sizing: LayoutValueKey {
    static var defaultValue: Self { Self() }
    var minimum: CGFloat? = nil
    var maximum: CGFloat = .infinity
    var fillCross = false
  }

  let axis: Axis, wraps: Bool
  let distribution: Distribution, runDistribution: Distribution
  let itemAlignment: ItemAlignment
  let spacing: CGFloat, runSpacing: CGFloat
  let hugMain: Bool, hugCross: Bool

  private struct Item {
    let index: Int, sizing: Sizing
    var main: CGFloat, cross: CGFloat = 0, baseline: CGFloat = 0
  }
  private struct Run {
    var items: [Item] = []
    var main: CGFloat = 0, cross: CGFloat = 0, baseline: CGFloat = 0
  }

  private func proposal(main: CGFloat?, cross: CGFloat? = nil) -> ProposedViewSize {
    axis == .horizontal ? .init(width: main, height: cross) : .init(width: cross, height: main)
  }

  private func measure(_ views: Subviews, limit: CGFloat?) -> [Run] {
    var runs: [Run] = [], run = Run()
    for index in views.indices where views[index][Origin.self] == nil {
      let view = views[index], sizing = view[Sizing.self]
      let ideal = view.sizeThatFits(proposal(main: limit))
      let natural = axis == .horizontal ? ideal.width : ideal.height
      let basis = limit != nil ? sizing.minimum ?? natural : natural
      if wraps, let limit, !run.items.isEmpty, run.main + spacing + basis > limit {
        runs.append(run)
        run = Run()
      }
      run.main += (run.items.isEmpty ? 0 : spacing) + basis
      run.items.append(Item(index: index, sizing: sizing, main: basis))
    }
    if !run.items.isEmpty { runs.append(run) }
    for i in runs.indices {
      if let limit { distributeFill(in: &runs[i], limit: limit) }
      var descent: CGFloat = 0
      for j in runs[i].items.indices {
        let item = runs[i].items[j]
        let dims = views[item.index].dimensions(in: proposal(main: item.main))
        let cross = axis == .horizontal ? dims.height : dims.width
        runs[i].items[j].cross = cross
        runs[i].cross = max(runs[i].cross, cross)
        if itemAlignment == .baseline {
          let baseline = dims[VerticalAlignment.firstTextBaseline]
          runs[i].items[j].baseline = baseline
          runs[i].baseline = max(runs[i].baseline, baseline)
          descent = max(descent, cross - baseline)
        }
      }
      if itemAlignment == .baseline { runs[i].cross = runs[i].baseline + descent }
    }
    return runs
  }

  // Divide the row or column equally, redistributing what a capped item cannot take.
  private func distributeFill(in run: inout Run, limit: CGFloat) {
    var active = run.items.indices.filter { run.items[$0].sizing.minimum != nil }
    var available = limit - run.main + active.reduce(0) { $0 + run.items[$1].main }
    while !active.isEmpty {
      let share = available / CGFloat(active.count)
      var assigned: CGFloat = 0
      for i in active {
        let sizing = run.items[i].sizing
        let length = max(sizing.minimum ?? 0, min(share, sizing.maximum))
        run.main += length - run.items[i].main
        run.items[i].main = length
        assigned += length
      }
      let over = assigned > available
      let remaining = active.filter { over ? run.items[$0].main <= share : run.items[$0].main >= share }
      if remaining.count == active.count { break }
      available -= assigned - remaining.reduce(0) { $0 + run.items[$1].main }
      active = remaining
    }
  }

  private func mainLimit(_ p: ProposedViewSize) -> CGFloat? {
    let limit = axis == .horizontal ? p.width : p.height
    return limit?.isFinite == true ? limit : nil
  }

  private func crossExtent(_ runs: [Run]) -> CGFloat {
    runs.reduce(0) { $0 + $1.cross } + CGFloat(max(0, runs.count - 1)) * runSpacing
  }

  func sizeThatFits(proposal p: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let limit = mainLimit(p), runs = measure(subviews, limit: limit)
    let crossLimit = axis == .horizontal ? p.height : p.width
    let naturalMain = max(0, runs.map { $0.main }.max() ?? 0)
    let naturalCross = max(0, crossExtent(runs))
    let main = hugMain ? naturalMain : limit ?? naturalMain
    let cross = !hugCross && crossLimit?.isFinite == true ? crossLimit ?? naturalCross : naturalCross
    return axis == .horizontal ? CGSize(width: main, height: cross) : CGSize(width: cross, height: main)
  }

  func placeSubviews(in bounds: CGRect, proposal p: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    for child in subviews {
      if let origin = child[Origin.self] {
        child.place(at: CGPoint(x: bounds.minX + origin.x, y: bounds.minY + origin.y), anchor: .topLeading, proposal: .unspecified)
      }
    }
    let runs = measure(subviews, limit: mainLimit(p))
    let main = axis == .horizontal ? bounds.width : bounds.height
    let cross = axis == .horizontal ? bounds.height : bounds.width
    let free = max(0, cross - crossExtent(runs))
    let allFill = runs.allSatisfy { $0.items.allSatisfy { $0.sizing.fillCross } }
    let stretch = !runs.isEmpty && (!wraps || (runDistribution != .between && allFill))
    let extra = stretch ? free / CGFloat(runs.count) : 0
    let runOffsets = runDistribution.offsets(free: stretch ? 0 : free, count: runs.count)
    var y = runOffsets.start
    for run in runs {
      let height = run.cross + extra
      let offsets = distribution.offsets(free: main - run.main, count: run.items.count)
      var x = offsets.start
      for item in run.items {
        let child = subviews[item.index]
        let size = proposal(main: item.main, cross: item.sizing.fillCross ? height : nil)
        let stretched = item.sizing.fillCross ? child.dimensions(in: size) : nil
        let delta = height - ((axis == .horizontal ? stretched?.height : stretched?.width) ?? item.cross)
        let dy: CGFloat
        switch itemAlignment {
        case .start: dy = 0
        case .center: dy = delta / 2
        case .end: dy = delta
        case .baseline: dy = run.baseline - (stretched?[VerticalAlignment.firstTextBaseline] ?? item.baseline)
        }
        let point = axis == .horizontal ? CGPoint(x: x, y: y + dy) : CGPoint(x: y + dy, y: x)
        child.place(at: CGPoint(x: bounds.minX + point.x, y: bounds.minY + point.y), anchor: .topLeading, proposal: size)
        x += item.main + spacing + offsets.gap
      }
      y += height + runSpacing + runOffsets.gap
    }
  }
}`;
