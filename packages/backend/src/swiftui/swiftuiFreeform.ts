import {
  freeformPlacement,
  stretchFreeformChild,
  type FreeformAxis,
} from "../common/freeformLayout";
import { indentString } from "../common/indentString";
import { pathNumber } from "../common/shapeOutline";
import { maskLayerGroups } from "../common/maskLayers";
import { nativeMask } from "../common/nativeMasks";
import { swiftuiOutline } from "./builderImpl/swiftuiOutline";
import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";

const swiftAxis = ({ anchor, origin, size }: FreeformAxis) =>
  `.init(anchor: ${anchor}, origin: .init(fraction: ${pathNumber(origin.fraction)}, offset: ${pathNumber(origin.offset)})${size ? `, size: .init(fraction: ${pathNumber(size.fraction)}, offset: ${pathNumber(size.offset)})` : ""})`;

export const swiftPlacement = (plan: { x: FreeformAxis; y: FreeformAxis }) =>
  `.init(x: ${swiftAxis(plan.x)}, y: ${swiftAxis(plan.y)})`;

export function swiftuiFreeform(
  frame: Pick<NormalizedFrame, "width" | "height" | "children">,
  render: (node: NormalizedNode) => string,
) {
  const placements: string[] = [];
  const views: string[] = [];
  function layout(placements: string[], views: string[]) {
    return `FigmaFreeformLayout(designSize: CGSize(width: ${pathNumber(frame.width)}, height: ${pathNumber(frame.height)}), children: [\n${indentString(placements.join(",\n"))}\n]) {\n${indentString(views.join("\n"))}\n}`;
  }
  function place(child: NormalizedNode, placements: string[], views: string[]) {
    const plan = freeformPlacement(child, frame);
    const view = render(stretchFreeformChild(child, plan));
    if (!view) return;
    placements.push(swiftPlacement(plan));
    views.push(view);
  }
  const fullAxis = swiftAxis({
    anchor: 0,
    origin: { fraction: 0, offset: 0 },
    size: { fraction: 1, offset: 0 },
  });
  for (const group of maskLayerGroups(frame.children, nativeMask)) {
    if (group.kind === "layer") {
      place(group.node, placements, views);
      continue;
    }
    const { outline, opacity } = group.mask;
    if (!opacity) continue;
    const innerPlacements: string[] = [],
      innerViews: string[] = [];
    for (const child of group.layers) place(child, innerPlacements, innerViews);
    if (!innerViews.length) continue;
    placements.push(`.init(x: ${fullAxis}, y: ${fullAxis})`);
    views.push(
      layout(innerPlacements, innerViews) +
        `\n.clipShape(${swiftuiOutline(outline, false)}, style: FillStyle(eoFill: ${outline.evenOdd}))` +
        (opacity < 1 ? `\n.opacity(${pathNumber(opacity)})` : ""),
    );
  }
  return layout(placements, views);
}

export const swiftPlacementSource = `struct FigmaPlacement {
  struct RelativeValue {
    let fraction: CGFloat
    let offset: CGFloat
    func resolve(_ extent: CGFloat) -> CGFloat { fraction * extent + offset }
  }
  struct Axis {
    let anchor: CGFloat
    let origin: RelativeValue
    var size: RelativeValue? = nil
  }
  let x: Axis; let y: Axis

  func place(_ view: LayoutSubview, in bounds: CGRect) {
    let target = CGPoint(x: bounds.minX + x.origin.resolve(bounds.width), y: bounds.minY + y.origin.resolve(bounds.height))
    let width = x.size.map { max(0, $0.resolve(bounds.width)) }
    let height = y.size.map { max(0, $0.resolve(bounds.height)) }
    view.place(at: target, anchor: UnitPoint(x: x.anchor, y: y.anchor), proposal: .init(width: width, height: height))
  }
}`;

export const swiftFreeformSource = `struct FigmaFreeformLayout: Layout {
  let designSize: CGSize
  let children: [FigmaPlacement]

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    func dimension(_ value: CGFloat?, fallback: CGFloat) -> CGFloat {
      if let value, value.isFinite { return value }
      return fallback
    }
    return CGSize(width: dimension(proposal.width, fallback: designSize.width),
                  height: dimension(proposal.height, fallback: designSize.height))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    for (view, child) in zip(subviews, children) {
      child.place(view, in: bounds)
    }
  }
}`;
