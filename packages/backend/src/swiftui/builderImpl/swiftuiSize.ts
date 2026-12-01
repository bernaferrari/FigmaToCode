import type { NormalizedNode } from "../../normalizedNode";
import { nativeNodeSize } from "../../common/nodeWidthHeight";
import { numberToFixedString } from "../../common/numToAutoFixed";

export const swiftuiSize = (
  node: NormalizedNode,
): { width: string; height: string; constraints: string[] } => {
  const size = nativeNodeSize(node);

  const constraintProps: string[] = [];
  let width = "";
  let height = "";

  // Handle width and height
  if (typeof size.width === "number") {
    width = `width: ${numberToFixedString(size.width)}`;
  }
  if (typeof size.height === "number") {
    height = `height: ${numberToFixedString(size.height)}`;
  }

  // Swift requires the frame labels in this order, including when an axis fills.
  if (node.minWidth != null)
    constraintProps.push(`minWidth: ${numberToFixedString(node.minWidth)}`);
  if (node.maxWidth != null)
    constraintProps.push(`maxWidth: ${numberToFixedString(node.maxWidth)}`);
  else if (size.width === "fill") constraintProps.push("maxWidth: .infinity");
  if (node.minHeight != null)
    constraintProps.push(`minHeight: ${numberToFixedString(node.minHeight)}`);
  if (node.maxHeight != null)
    constraintProps.push(`maxHeight: ${numberToFixedString(node.maxHeight)}`);
  else if (size.height === "fill") constraintProps.push("maxHeight: .infinity");

  return {
    width,
    height,
    constraints: constraintProps,
  };
};
