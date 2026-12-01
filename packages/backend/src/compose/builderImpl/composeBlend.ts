import type { NormalizedNode } from "../../normalizedNode";
import { numberToFixedString } from "../../common/numToAutoFixed";

/**
 * Handles opacity transformations for Jetpack Compose
 * Maps to Modifier.alpha() in Compose
 */
export const composeOpacity = (node: NormalizedNode, child: string): string => {
  if (node.opacity !== undefined && node.opacity !== 1 && child !== "") {
    const opacity = numberToFixedString(node.opacity);
    return `Box(
    modifier = Modifier.alpha(${opacity}f)
) {
    ${child}
}`;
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
    return `Box(
    modifier = Modifier.alpha(0f)
) {
    ${child}
}`;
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
  return `Box(
    modifier = Modifier.graphicsLayer {
        rotationZ = ${degrees}f
        transformOrigin = TransformOrigin(0f, 0f)
    }
) {
    ${child}
}`;
};
