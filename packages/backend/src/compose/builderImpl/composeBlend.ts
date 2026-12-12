import type { NormalizedNode } from "../../normalizedNode";
import { numberToFixedString } from "../../common/numToAutoFixed";
import { paintedOutsets } from "../../common/paintedOutsets";
import { composeLayout } from "../composeLayout";

/**
 * Handles opacity transformations for Jetpack Compose
 * Maps to Modifier.alpha() in Compose
 */
export const composeOpacity = (node: NormalizedNode, child: string): string => {
  if (node.opacity !== undefined && node.opacity !== 1 && child !== "") {
    const opacity = numberToFixedString(node.opacity);
    const outsets = paintedOutsets(node);
    const bounds = Object.entries(outsets).filter(([, value]) => value > 0);
    const modifier = bounds.length
      ? `graphicsLayer(alpha = ${opacity}f, outsets = androidx.compose.ui.graphics.LayerOutsets(${bounds.map(([edge, value]) => `${edge} = ${numberToFixedString(value)}.dp`).join(", ")}))`
      : `alpha(${opacity}f)`;
    return composeLayout("Box", child, { modifier: `Modifier.${modifier}` });
  }
  return child;
};

/**
 * Handles visibility transformations for Jetpack Compose
 * Uses conditional rendering or alpha(0f) based on visibility
 */
export const composeVisibility = (
  node: NormalizedNode,
  child: string,
): string => {
  // [when testing] node.visible can be undefined
  if (node.visible !== undefined && !node.visible && child !== "") {
    // In Compose, we can either use conditional rendering or set alpha to 0
    // Using alpha(0f) to maintain layout space (similar to visibility: hidden in CSS)
    return composeLayout("Box", child, { modifier: "Modifier.alpha(0f)" });
  }
  return child;
};

export const composeRotation = (
  node: NormalizedNode,
  child: string,
): string => {
  // Figma's local axes rotate around the layer origin. Compose angles run clockwise.
  const degrees = numberToFixedString(
    -((node.rotation ?? 0) + (node.cumulativeRotation ?? 0)),
  );
  if (Number(degrees) === 0 || !child) return child;
  return composeLayout("Box", child, {
    modifier: `Modifier.graphicsLayer {
    rotationZ = ${degrees}f
    transformOrigin = TransformOrigin(0f, 0f)
}`,
  });
};
