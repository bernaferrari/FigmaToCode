import type { NormalizedNode } from "../normalizedNode";
import {
  flutterVisibility,
  flutterOpacity,
  flutterRotation,
} from "./builderImpl/flutterBlend";

import { flutterSize } from "./builderImpl/flutterSize";
import { flutterContainer } from "./flutterContainer";
import {
  commonIsAbsolutePosition,
  getCommonPositionValue,
} from "../common/commonPosition";
import { generateWidgetCode } from "../common/numToAutoFixed";

export class FlutterDefaultBuilder {
  child: string;
  usesImageFilter = false;
  rotationApplied: boolean = false;
  imagePlaceholderMode: "remote" | "asset";

  constructor(
    optChild: string,
    imagePlaceholderMode: "remote" | "asset" = "remote",
  ) {
    this.child = optChild;
    this.imagePlaceholderMode = imagePlaceholderMode;
  }

  createContainer(node: NormalizedNode): this {
    this.child = flutterContainer(node, this.child, this.imagePlaceholderMode);
    this.rotationApplied = true;

    return this;
  }

  blendAttr(node: NormalizedNode): this {
    const blur = node.effects.find(
      (effect) =>
        effect.type === "LAYER_BLUR" &&
        effect.visible !== false &&
        effect.radius > 0,
    );
    if (this.child && blur?.type === "LAYER_BLUR") {
      this.usesImageFilter = true;
      this.child = generateWidgetCode("ImageFiltered", {
        imageFilter: `ImageFilter.blur(sigmaX: ${blur.radius}, sigmaY: ${blur.radius})`,
        child: this.child,
      });
    }
    // Only apply rotation via Transform if it wasn't already handled in the container
    if ("rotation" in node && !this.rotationApplied) {
      this.child = flutterRotation(node, this.child);
    }

    if ("visible" in node) {
      this.child = flutterVisibility(node, this.child);
    }
    if ("opacity" in node) {
      this.child = flutterOpacity(node, this.child);
    }
    return this;
  }

  position(node: NormalizedNode): this {
    if (!node.parent || !this.child) return this;
    if (commonIsAbsolutePosition(node)) {
      const { x, y } = getCommonPositionValue(node);
      this.child = generateWidgetCode("Positioned", {
        left: x,
        top: y,
        // Opposite insets give FILL a finite frame-sized constraint at its offset.
        right: node.layoutSizingHorizontal === "FILL" ? -x : "",
        bottom: node.layoutSizingVertical === "FILL" ? -y : "",
        child: this.child,
      });
    } else if (flutterSize(node).isExpanded) {
      this.child = generateWidgetCode("Expanded", { child: this.child });
    }
    return this;
  }
}
