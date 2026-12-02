import type { NormalizedNode } from "../../normalizedNode";
import { commonStroke } from "./../../common/commonStroke";
import { getCommonRadius } from "../../common/commonRadius";
import { numberToFixedString } from "../../common/numToAutoFixed";
import { swiftUISolidColor } from "./swiftuiColor";
import { SwiftUIElement } from "./swiftuiParser";
import { SwiftUIModifier } from "types";

const swiftUIStroke = (node: NormalizedNode): number => {
  if (!("strokes" in node) || !node.strokes || node.strokes.length === 0) {
    return 0;
  }

  const stroke = commonStroke(node);

  if (!stroke) {
    return 0;
  }

  if ("all" in stroke) {
    return stroke.all;
  }

  return Math.max(stroke.left, stroke.top, stroke.right, stroke.bottom);
};

/** Paint strokes in overlays so they do not change the layer’s measured size. */
export const swiftuiBorder = (node: NormalizedNode): string[] | null => {
  if (!("strokes" in node) || !node.strokes || node.strokes.length === 0) {
    return null;
  }

  const width = swiftUIStroke(node);
  if (!width) return null;

  const dashes = ("dashPattern" in node && node.dashPattern) || [];
  const strokeWidth = numberToFixedString(width);
  const strokeStyle = dashes.some((length) => length > 0)
    ? `style: StrokeStyle(lineWidth: ${strokeWidth}, dash: [${dashes.join(", ")}])`
    : `lineWidth: ${strokeWidth}`;
  return node.strokes.flatMap((stroke) => {
    const color = swiftUISolidColor(stroke);
    if (!color) return [];
    const modifier: SwiftUIModifier = ["stroke", `${color}, ${strokeStyle}`];
    if (node.type === "LINE") {
      // A line measures zero points high. Paint its stroke once, centered on its axis.
      return [
        `GeometryReader { geometry in
  Path { path in
    path.move(to: .zero)
    path.addLine(to: CGPoint(x: geometry.size.width, y: 0))
  }
  .stroke(${color}, ${strokeStyle})
}`,
      ];
    }
    return [
      new SwiftUIElement(getViewType(node))
        .addModifier(strokeInset(node, width))
        .addModifier(modifier)
        .toString(),
    ];
  });
};

const getViewType = (node: NormalizedNode): string => {
  if (node.type === "ELLIPSE") {
    return "Ellipse()";
  }

  const corner = swiftuiCornerRadius(node);
  if (corner) {
    return `RoundedRectangle(cornerRadius: ${corner})`;
  } else {
    return "Rectangle()";
  }
};

const strokeInset = (
  node: NormalizedNode,
  width: number,
): [string, string | null] => {
  switch (node.strokeAlign) {
    case "INSIDE":
      return ["inset", `by: ${numberToFixedString(width / 2)}`];
    case "OUTSIDE":
      return ["inset", `by: -${numberToFixedString(width / 2)}`];
    default:
      return ["inset", null];
  }
};

/**
 * Produce a Rectangle with border radius.
 * The reason this was extracted into its own method is for reusability in [swiftuiBorder],
 * where a RoundedRectangle is needed again to be part of the overlay.
 *
 * @param node with cornerRadius and topLeftRadius properties.
 * @returns a string with RoundedRectangle, if node has a corner larger than zero; else "".
 */
export const swiftuiCornerRadius = (node: NormalizedNode): string => {
  const radius = getCommonRadius(node);
  if ("all" in radius) {
    if (radius.all > 0) {
      return numberToFixedString(radius.all);
    } else {
      return "";
    }
  }

  // SwiftUI doesn't support individual corner radius, so get the largest one
  const maxBorder = Math.max(
    radius.topLeft,
    radius.topRight,
    radius.bottomLeft,
    radius.bottomRight,
  );

  if (maxBorder > 0) {
    return numberToFixedString(maxBorder);
  }

  return "";
};

/**
 * Produce a Rectangle with border radius.
 * The reason this was extracted into its own method is for reusability in [swiftuiBorder],
 * where a RoundedRectangle is needed again to be part of the overlay.
 *
 * @param node with cornerRadius and topLeftRadius properties.
 * @returns a string with RoundedRectangle, if node has a corner larger than zero; else "".
 */
export const swiftuiRoundedRectangle = (node: NormalizedNode): string => {
  const corner = swiftuiCornerRadius(node);
  if (corner) {
    return `RoundedRectangle(cornerRadius: ${corner})`;
  }

  return "";
};
