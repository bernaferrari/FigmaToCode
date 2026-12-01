import type { NormalizedNode } from "../normalizedNode";
import { retrieveTopFill } from "../common/retrieveFill";
import { getCommonRadius } from "../common/commonRadius";
import { composeSize } from "./builderImpl/composeSize";
import { composeBorder } from "./builderImpl/composeBorder";
import { composeColor } from "./builderImpl/composeColor";
import { composeShadow } from "./builderImpl/composeShadow";
import { addWarning } from "../common/commonConversionWarnings";

export const composeContainerModifier = (node: NormalizedNode): string => {
  const modifiers: string[] = [];
  // Determine if we need a specific container type
  if ("fills" in node) {
    const topFill = retrieveTopFill(node.fills);
    if (topFill?.type === "IMAGE")
      addWarning("Image fills are replaced with placeholders in Compose");
    if (topFill) {
      // Background color or gradient
      const backgroundModifier = composeColor(topFill);
      if (backgroundModifier) {
        modifiers.push(backgroundModifier);
      }
    }
  }

  // Size modifiers
  const sizeModifier = composeSize(node);
  if (sizeModifier) {
    modifiers.push(sizeModifier);
  }

  // Border radius
  let shape = null;
  if ("cornerRadius" in node || "topLeftRadius" in node) {
    const radius = getCommonRadius(node);
    if ("all" in radius && radius.all > 0) {
      shape = `RoundedCornerShape(${radius.all}.dp)`;
      modifiers.push(`clip(${shape})`);
    } else if ("topLeft" in radius) {
      shape = `RoundedCornerShape(
        topStart = ${radius.topLeft}.dp,
        topEnd = ${radius.topRight}.dp,
        bottomEnd = ${radius.bottomRight}.dp,
        bottomStart = ${radius.bottomLeft}.dp
    )`;
      modifiers.push(`clip(${shape})`);
    }
  }

  // Border
  if ("strokes" in node && node.strokes.length > 0) {
    const borderModifier = composeBorder(node, shape);
    if (borderModifier) {
      modifiers.push(borderModifier);
    }
  }

  // Shadow/elevation
  if ("effects" in node && node.effects.length > 0) {
    const shadowModifier = composeShadow(node.effects);
    if (shadowModifier) {
      modifiers.push(shadowModifier);
    }
  }

  return modifiers.length ? `Modifier.${modifiers.join(".")}` : "";
};
