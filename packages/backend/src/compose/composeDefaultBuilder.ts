import type { NormalizedNode } from "../normalizedNode";
import {
  composeVisibility,
  composeOpacity,
  composeRotation,
} from "./builderImpl/composeBlend";

import { composeContainer } from "./composeContainer";
import {
  commonIsAbsolutePosition,
  getCommonPositionValue,
} from "../common/commonPosition";

export class ComposeDefaultBuilder {
  child: string;

  constructor(optChild: string) {
    this.child = optChild;
  }

  createContainer(node: NormalizedNode): this {
    this.child = composeContainer(node, this.child);

    return this;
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
      // In Compose, absolute positioning is handled differently
      // We use offset modifier instead of a positioned wrapper
      this.child = `Box(
    modifier = Modifier.offset(x = ${x}.dp, y = ${y}.dp)
) {
    ${this.child}
}`;
    }
    return this;
  }
}
