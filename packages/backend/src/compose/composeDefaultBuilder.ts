import { numberToFixedString as num } from "../common/numToAutoFixed";
import type { SizeValue } from "types";
import { nodeSize } from "../common/nodeWidthHeight";
import type { NormalizedNode } from "../normalizedNode";
import { composeLayout, composeModifier } from "./composeLayout";
import { composePhysicalAlignment } from "./builderImpl/composeAutoLayout";
import {
  composeVisibility,
  composeOpacity,
  composeRotation,
} from "./builderImpl/composeBlend";

import {
  commonIsAbsolutePosition,
  getCommonPositionValue,
} from "../common/commonPosition";

export function composeFreeformAnchors(node: NormalizedNode) {
  if (
    node.parent?.layoutMode !== "NONE" ||
    !("constraints" in node) ||
    !node.constraints
  )
    return {};
  const { width, height } = nodeSize(node);
  const { x, y } = getCommonPositionValue(node);
  const { horizontal, vertical } = node.constraints;
  return {
    horizontal: fixedAnchor(horizontal, x, width, node.parent.width),
    vertical: fixedAnchor(vertical, y, height, node.parent.height),
  };
}

function fixedAnchor(
  mode: ConstraintType,
  start: number,
  size: SizeValue,
  extent: number,
) {
  if (typeof size !== "number" || (mode !== "CENTER" && mode !== "MAX")) return;
  return {
    mode,
    offset: start - (extent - size) / (mode === "CENTER" ? 2 : 1),
  };
}

// Absolute children can extend past the frame. Keep a finite proposal on fill axes.
export function composeAbsoluteOffset(
  node: NormalizedNode,
  x: number,
  y: number,
) {
  const width = node.layoutSizingHorizontal !== "FILL";
  const height = node.layoutSizingVertical !== "FILL";
  const wrap =
    width && height
      ? "wrapContentSize(AbsoluteAlignment.TopLeft, unbounded = true)"
      : width
        ? "wrapContentWidth(AbsoluteAlignment.Left, unbounded = true)"
        : height
          ? "wrapContentHeight(Alignment.Top, unbounded = true)"
          : "";
  const offset = `absoluteOffset(x = ${num(x)}.dp, y = ${num(y)}.dp)`;
  return wrap ? [wrap, offset] : [offset];
}

export class ComposeDefaultBuilder {
  child: string;

  constructor(optChild: string) {
    this.child = optChild;
  }

  blendAttr(node: NormalizedNode): this {
    if ("rotation" in node) {
      this.child = composeRotation(node, this.child);
    }

    if ("visible" in node) {
      this.child = composeVisibility(node, this.child);
    }
    // Draw zero-height lines with stroke alpha so a compositing layer cannot crop them.
    if (node.type !== "LINE" && "opacity" in node) {
      this.child = composeOpacity(node, this.child);
    }
    return this;
  }

  position(node: NormalizedNode): this {
    if (commonIsAbsolutePosition(node)) {
      const { x, y } = getCommonPositionValue(node);
      const { horizontal, vertical } = composeFreeformAnchors(node);
      const xAlign = horizontal
        ? horizontal.mode === "CENTER"
          ? "Center"
          : "Right"
        : "Left";
      const yAlign = vertical
        ? vertical.mode === "CENTER"
          ? "Center"
          : "Bottom"
        : "Top";
      const alignment =
        horizontal || vertical
          ? `align(${composePhysicalAlignment(xAlign, yAlign)})`
          : "";
      this.child = composeLayout("Box", this.child, {
        modifier: composeModifier([
          ...(alignment ? [alignment] : []),
          ...composeAbsoluteOffset(
            node,
            horizontal?.offset ?? x,
            vertical?.offset ?? y,
          ),
        ]),
      });
    }
    return this;
  }
}
