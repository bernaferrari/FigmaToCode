import { reflectionMatrix } from "../../common/commonPosition";
import type { NormalizedNode } from "../../normalizedNode";
import {
  generateWidgetCode,
  numberToFixedString,
} from "../../common/numToAutoFixed";

/**
 * https://api.flutter.dev/flutter/widgets/Opacity-class.html
 */
export const flutterOpacity = (node: NormalizedNode, child: string): string => {
  if (node.opacity !== undefined && node.opacity !== 1 && child !== "") {
    return generateWidgetCode("Opacity", {
      opacity: numberToFixedString(node.opacity),
      child: child,
    });
  }
  return child;
};

/**
 * https://api.flutter.dev/flutter/widgets/Visibility-class.html
 */
export const flutterVisibility = (
  node: NormalizedNode,
  child: string,
): string => {
  // [when testing] node.visible can be undefined

  if (node.visible !== undefined && !node.visible && child !== "") {
    return generateWidgetCode("Visibility", {
      visible: `${node.visible}`,
      child: child,
    });
  }
  return child;
};

/**
 * https://api.flutter.dev/flutter/widgets/Transform-class.html
 * that's how you convert angles to clockwise radians: angle * -pi/180
 */
export const flutterRotation = (
  node: NormalizedNode,
  child: string,
): string => {
  const matrix = generateRotationMatrix(node);
  return matrix && child
    ? generateWidgetCode("Transform", { transform: matrix, child })
    : child;
};

export const generateRotationMatrix = (node: NormalizedNode): string => {
  if (node.reflected) {
    const [a, b, c, d, x, y] = reflectionMatrix(node);
    return `Matrix4(${a}, ${b}, 0, 0, ${c}, ${d}, 0, 0, 0, 0, 1, 0, ${x}, ${y}, 0, 1)`;
  }
  const degrees = -((node.rotation ?? 0) + (node.cumulativeRotation ?? 0));
  const radians = Number(((degrees * Math.PI) / 180).toFixed(8));
  return radians ? `Matrix4.rotationZ(${radians})` : "";
};
