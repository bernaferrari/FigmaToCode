import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";

type RelativeValue = { fraction: number; offset: number };
export type FreeformAxis = {
  origin: RelativeValue;
  anchor: number;
  size?: RelativeValue;
};

function axis(
  mode: ConstraintType | undefined,
  start: number,
  size: number,
  extent: number,
): FreeformAxis {
  switch (mode) {
    case "CENTER":
      return {
        anchor: 0.5,
        origin: { fraction: 0.5, offset: start + (size - extent) / 2 },
      };
    case "MAX":
      return {
        anchor: 1,
        origin: { fraction: 1, offset: start + size - extent },
      };
    case "STRETCH":
      return {
        anchor: 0,
        origin: { fraction: 0, offset: start },
        size: { fraction: 1, offset: size - extent },
      };
    case "SCALE":
      if (extent > 0)
        return {
          anchor: 0,
          origin: { fraction: start / extent, offset: 0 },
          size: { fraction: size / extent, offset: 0 },
        };
      break;
  }
  return { anchor: 0, origin: { fraction: 0, offset: start } };
}

export function freeformPlacement(
  child: NormalizedNode,
  frame: Pick<NormalizedFrame, "width" | "height">,
) {
  const constraints = "constraints" in child ? child.constraints : undefined;
  return {
    x: axis(constraints?.horizontal, child.x, child.width, frame.width),
    y: axis(constraints?.vertical, child.y, child.height, frame.height),
  };
}

export function stretchFreeformChild(
  child: NormalizedNode,
  placement: ReturnType<typeof freeformPlacement>,
): NormalizedNode {
  return {
    ...child,
    ...(placement.x.size && { layoutSizingHorizontal: "FILL" }),
    ...(placement.y.size && { layoutSizingVertical: "FILL" }),
  };
}

export function gridOverlayPlacement(
  child: NormalizedNode,
  frame: NormalizedNode,
) {
  const plan = freeformPlacement(child, frame);
  const padded = (axis: FreeformAxis, start: number, end: number) => {
    const resolve = (value: RelativeValue, origin: number) => ({
      fraction: value.fraction,
      offset: value.offset + (start + end) * value.fraction - origin,
    });
    return {
      anchor: axis.anchor,
      origin: resolve(axis.origin, start),
      size: axis.size && resolve(axis.size, 0),
    };
  };
  return {
    x: padded(
      plan.x,
      "paddingLeft" in frame ? (frame.paddingLeft ?? 0) : 0,
      "paddingRight" in frame ? (frame.paddingRight ?? 0) : 0,
    ),
    y: padded(
      plan.y,
      "paddingTop" in frame ? (frame.paddingTop ?? 0) : 0,
      "paddingBottom" in frame ? (frame.paddingBottom ?? 0) : 0,
    ),
  };
}

export function isBoundedFreeformFrame(
  node: NormalizedNode | undefined,
): node is NormalizedFrame {
  if (
    !node ||
    node.layoutMode !== "NONE" ||
    node.layoutSizingHorizontal === "HUG" ||
    node.layoutSizingVertical === "HUG"
  )
    return false;
  switch (node.type) {
    case "FRAME":
    case "COMPONENT":
    case "COMPONENT_SET":
    case "INSTANCE":
    case "SLOT":
      return true;
    default:
      return false;
  }
}

export function needsSwiftFreeform(frame: NormalizedFrame) {
  return (
    isBoundedFreeformFrame(frame) &&
    (frame.layoutSizingHorizontal === "FILL" ||
      frame.layoutSizingVertical === "FILL" ||
      frame.children.some(
        (child) =>
          "constraints" in child &&
          child.constraints &&
          (child.constraints.horizontal !== "MIN" ||
            child.constraints.vertical !== "MIN"),
      ))
  );
}
