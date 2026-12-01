import type { NormalizedNode } from "../normalizedNode";

export const isAbsoluteChild = (
  node: NormalizedNode,
): node is Extract<NormalizedNode, { layoutPositioning: string }> & {
  layoutPositioning: "ABSOLUTE";
} => "layoutPositioning" in node && node.layoutPositioning === "ABSOLUTE";

// Native flex and grid containers paint their in-flow children as one layer.
export function splitAutoLayoutLayers(
  children: readonly NormalizedNode[],
  reverse: boolean,
  isOverlay: (child: NormalizedNode) => boolean = isAbsoluteChild,
) {
  const flow = children.filter((child) => !isOverlay(child));
  const behind: NormalizedNode[] = [];
  const above: NormalizedNode[] = [];
  let sawFlow = false;
  let interleaved = false;
  const paintOrder = reverse ? [...children].reverse() : children;
  for (const child of paintOrder) {
    if (isOverlay(child)) {
      (sawFlow ? above : behind).push(child);
    } else {
      sawFlow = true;
      if (above.length) interleaved = true;
    }
  }
  return { flow, behind, above, interleaved };
}
