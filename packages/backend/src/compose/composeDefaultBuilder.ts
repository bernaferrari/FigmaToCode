import { numberToFixedString as num } from "../common/numToAutoFixed";
import type { NormalizedNode } from "../normalizedNode";
import {
  composeVisibility,
  composeOpacity,
  composeRotation,
} from "./builderImpl/composeBlend";

import {
  commonIsAbsolutePosition,
  getCommonPositionValue,
} from "../common/commonPosition";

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
      ? "wrapContentSize(AbsoluteAlignment.TopLeft, unbounded = true)."
      : width
        ? "wrapContentWidth(AbsoluteAlignment.Left, unbounded = true)."
        : height
          ? "wrapContentHeight(Alignment.Top, unbounded = true)."
          : "";
  return `${wrap}absoluteOffset(x = ${num(x)}.dp, y = ${num(y)}.dp)`;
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
      this.child = `Box(
    modifier = Modifier.${composeAbsoluteOffset(node, x, y)}
) {
    ${this.child}
}`;
    }
    return this;
  }
}
