import type { NormalizedNode } from "../../normalizedNode";
import { numberToFixedString } from "../../common/numToAutoFixed";

export const composeSize = (node: NormalizedNode): string | null => {
  const modifiers: string[] = [];

  if ("width" in node && "height" in node) {
    const width = numberToFixedString(node.width);
    const height = numberToFixedString(node.height);

    const hugWidth =
      node.layoutSizingHorizontal === "HUG" ||
      (node.type === "TEXT" && node.textAutoResize === "WIDTH_AND_HEIGHT");
    const hugHeight =
      node.layoutSizingVertical === "HUG" ||
      (node.type === "TEXT" &&
        (node.textAutoResize === "WIDTH_AND_HEIGHT" ||
          node.textAutoResize === "HEIGHT"));
    if (node.layoutSizingHorizontal === "FILL")
      modifiers.push("fillMaxWidth()");
    else if (!hugWidth && node.width > 0) modifiers.push(`width(${width}.dp)`);
    if (node.layoutSizingVertical === "FILL") modifiers.push("fillMaxHeight()");
    else if (!hugHeight && node.height > 0)
      modifiers.push(`height(${height}.dp)`);

    // Handle special cases for size constraints
    if ("constraints" in node) {
      const constraints = node.constraints;

      if (constraints.horizontal === "STRETCH") {
        modifiers.push("fillMaxWidth()");
      } else if (constraints.horizontal === "SCALE") {
        modifiers.push("wrapContentWidth()");
      }

      if (constraints.vertical === "STRETCH") {
        modifiers.push("fillMaxHeight()");
      } else if (constraints.vertical === "SCALE") {
        modifiers.push("wrapContentHeight()");
      }
    }
  }

  return modifiers.length > 0 ? modifiers.join(".") : null;
};
