import type { NormalizedNode } from "../normalizedNode";
import {
  flutterVisibility,
  flutterOpacity,
  flutterRotation,
} from "./builderImpl/flutterBlend";

import { flutterContainer } from "./flutterContainer";
import {
  commonIsAbsolutePosition,
  getCommonPositionValue,
} from "../common/commonPosition";
import { generateWidgetCode } from "../common/numToAutoFixed";

export class FlutterDefaultBuilder {
  child: string;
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
    if (commonIsAbsolutePosition(node)) {
      const { x, y } = getCommonPositionValue(node);
      this.child = generateWidgetCode("Positioned", {
        left: x,
        top: y,
        child: this.child,
      });
    }
    return this;
  }
}
