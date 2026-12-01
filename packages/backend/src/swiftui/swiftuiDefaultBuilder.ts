import type { NormalizedNode } from "../normalizedNode";
import { numberToFixedString } from "./../common/numToAutoFixed";
import { swiftuiEffects } from "./builderImpl/swiftuiEffects";
import {
  swiftuiBorder,
  swiftuiCornerRadius,
} from "./builderImpl/swiftuiBorder";
import { swiftuiPadding } from "./builderImpl/swiftuiPadding";
import { swiftuiSize } from "./builderImpl/swiftuiSize";

import {
  swiftuiVisibility,
  swiftuiOpacity,
  swiftuiRotation,
  swiftuiBlendMode,
} from "./builderImpl/swiftuiBlend";
import {
  commonIsAbsolutePosition,
  getCommonPositionValue,
} from "../common/commonPosition";
import { SwiftUIElement } from "./builderImpl/swiftuiParser";
import { SwiftUIModifier } from "types";
import { swiftuiSolidColor } from "./builderImpl/swiftuiColor";

export class SwiftuiDefaultBuilder {
  element: SwiftUIElement;

  constructor(kind: string = "") {
    this.element = new SwiftUIElement(kind);
  }

  pushModifier(...args: (SwiftUIModifier | null)[]): void {
    args.forEach((modifier) => {
      if (modifier) {
        this.element.addModifier(modifier);
      }
    });
  }

  commonPositionStyles(node: NormalizedNode): this {
    this.blend(node);
    this.position(node);
    if (
      node.stackingIndex != null &&
      node.parent &&
      "itemReverseZIndex" in node.parent &&
      node.parent.itemReverseZIndex
    )
      this.pushModifier(["zIndex", String(node.stackingIndex)]);
    return this;
  }

  blend(node: NormalizedNode): this {
    this.pushModifier(
      swiftuiVisibility(node),
      swiftuiRotation(node),
      swiftuiOpacity(node),
      swiftuiBlendMode(node),
    );

    return this;
  }

  topLeftToCenterOffset(
    x: number,
    y: number,
    node: NormalizedNode,
    parent: NormalizedNode | undefined,
  ): { centerX: number; centerY: number } {
    if (!parent || !("width" in parent)) {
      return { centerX: 0, centerY: 0 };
    }
    // Find the child's center coordinates
    const centerX = x + node.width / 2;
    const centerY = y + node.height / 2;

    // Calculate the center-based offset
    const centerBasedX = centerX - parent.width / 2;
    const centerBasedY = centerY - parent.height / 2;

    return { centerX: centerBasedX, centerY: centerBasedY };
  }

  position(node: NormalizedNode): this {
    if (commonIsAbsolutePosition(node)) {
      const { x, y } = getCommonPositionValue(node);
      const { centerX, centerY } = this.topLeftToCenterOffset(
        x,
        y,
        node,
        node.parent,
      );

      this.pushModifier([
        `offset`,
        `x: ${numberToFixedString(centerX)}, y: ${numberToFixedString(centerY)}`,
      ]);
    }
    return this;
  }

  shapeBorder(node: NormalizedNode): this {
    const borders = swiftuiBorder(node);
    if (borders) {
      borders.forEach((border) => {
        this.element.addModifierMixed("overlay", border);
      });
    }
    return this;
  }

  shapeBackground(node: NormalizedNode): this {
    if ("fills" in node) {
      const background = swiftuiSolidColor(node, "fills");
      if (background) {
        this.pushModifier([`background`, background]);
      }
    }
    return this;
  }

  shapeForeground(node: NormalizedNode): this {
    if (!("children" in node) || node.children.length === 0) {
      this.pushModifier([`foregroundColor`, ".clear"]);
    }
    return this;
  }

  cornerRadius(node: NormalizedNode): this {
    const corner = swiftuiCornerRadius(node);
    if (corner) {
      this.pushModifier([`cornerRadius`, corner]);
    }
    return this;
  }

  clipContent(): this {
    this.pushModifier(["clipped", ""]);
    return this;
  }

  effects(node: NormalizedNode): this {
    this.pushModifier(...swiftuiEffects(node));
    return this;
  }

  size(node: NormalizedNode, alignment = ""): this {
    const { fixed, flexible } = swiftuiSize(node);
    if (node.layoutMode === "HORIZONTAL" || node.layoutMode === "VERTICAL") {
      const horizontal =
        node.layoutMode === "HORIZONTAL"
          ? node.primaryAxisAlignItems
          : node.counterAxisAlignItems;
      const vertical =
        node.layoutMode === "VERTICAL"
          ? node.primaryAxisAlignItems
          : node.counterAxisAlignItems;
      const x =
        horizontal === "MAX"
          ? "trailing"
          : horizontal === "CENTER"
            ? "center"
            : "leading";
      const y =
        vertical === "MAX"
          ? "bottom"
          : vertical === "CENTER"
            ? "center"
            : "top";
      if (x !== "center" || y !== "center")
        alignment = `alignment: Alignment(horizontal: .${x}, vertical: .${y})`;
    }
    for (const args of [fixed, flexible]) {
      if (args.length)
        this.pushModifier([
          "frame",
          [...args, alignment].filter(Boolean).join(", "),
        ]);
    }
    return this;
  }

  autoLayoutPadding(node: NormalizedNode): this {
    if ("paddingLeft" in node) {
      this.pushModifier(swiftuiPadding(node));
    }
    return this;
  }

  build(indentLevel: number = 0): string {
    // this.element.element = kind;
    return this.element.toString(indentLevel);
  }
}
