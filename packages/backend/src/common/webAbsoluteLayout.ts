import type { NormalizedNode } from "../normalizedNode";
import {
  commonIsAbsolutePosition,
  getCommonPositionValue,
} from "./commonPosition";
import { numberToFixedString as num } from "./numToAutoFixed";
import type { HTMLSettings } from "types";

type CSSValue = number | string;
type Axis = { start?: CSSValue; end?: number; size?: string };

function axisLayout(
  mode: ConstraintType,
  start: number,
  size: number,
  extent: number,
): Axis {
  switch (mode) {
    case "MIN":
      return { start };
    case "MAX":
      return { end: extent - start - size };
    case "CENTER": {
      const offset = start - extent / 2;
      return {
        start:
          offset === 0
            ? "50%"
            : `calc(50% ${offset < 0 ? "-" : "+"} ${num(Math.abs(offset))}px)`,
      };
    }
    case "STRETCH":
      return { start, end: extent - start - size, size: "auto" };
    case "SCALE":
      return extent > 0
        ? {
            start: `${num((100 * start) / extent)}%`,
            size: `${num((100 * size) / extent)}%`,
          }
        : { start };
  }
}

export function webAbsoluteLayout(
  node: NormalizedNode,
  settings?: HTMLSettings,
) {
  if (!commonIsAbsolutePosition(node)) return;
  const { x, y } = getCommonPositionValue(node, settings);
  const parent = node.parent;
  const constraints = "constraints" in node ? node.constraints : undefined;
  const horizontal: Axis =
    parent && constraints
      ? axisLayout(constraints.horizontal, x, node.width, parent.width)
      : { start: x };
  const vertical: Axis =
    parent && constraints
      ? axisLayout(constraints.vertical, y, node.height, parent.height)
      : { start: y };
  const insets = {
    left: horizontal.start,
    top: vertical.start,
    right: horizontal.end,
    bottom: vertical.end,
  };
  return { insets, width: horizontal.size, height: vertical.size };
}

export function webImageNeedsBackground(
  node: NormalizedNode,
  settings: HTMLSettings,
) {
  const size = webAbsoluteLayout(node, settings);
  return (
    ("children" in node && node.children.length > 0) ||
    size?.width === "auto" ||
    size?.height === "auto"
  );
}
