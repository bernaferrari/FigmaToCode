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
    if ("opacity" in node) {
      this.child = composeOpacity(node, this.child);
    }
    return this;
  }

  position(node: NormalizedNode): this {
    if (commonIsAbsolutePosition(node)) {
      const { x, y } = getCommonPositionValue(node);
      this.child = `Box(
    modifier = Modifier.absoluteOffset(x = ${x}.dp, y = ${y}.dp)
) {
    ${this.child}
}`;
    }
    return this;
  }
}
