import type { NormalizedNode } from "../../normalizedNode";
import type { commonStroke } from "../../common/commonStroke";
import {
  generateWidgetCode,
  skipDefaultProperty,
} from "./../../common/numToAutoFixed";
import { flutterColorFromFills } from "./flutterColor";

export function flutterStrokeAlign(node: NormalizedNode): string {
  if (node.strokeAlign === "CENTER") return "BorderSide.strokeAlignCenter";
  if (node.strokeAlign === "OUTSIDE") return "BorderSide.strokeAlignOutside";
  return "";
}

export const flutterBorder = (
  node: NormalizedNode,
  stroke: ReturnType<typeof commonStroke>,
  paintInside = false,
): string => {
  if (!stroke) {
    return "";
  }

  const color = skipDefaultProperty(
    flutterColorFromFills(node, "strokes"),
    "Colors.black",
  );

  const strokeAlign = paintInside ? "" : flutterStrokeAlign(node);

  if ("all" in stroke) {
    if (stroke.all === 0) {
      return "";
    }

    return generateWidgetCode("Border.all", {
      width: stroke.all,
      strokeAlign: strokeAlign,
      color: color,
    });
  } else {
    return generateWidgetCode("Border", {
      left: generateBorderSideCode(stroke.left, strokeAlign, color),
      top: generateBorderSideCode(stroke.top, strokeAlign, color),
      right: generateBorderSideCode(stroke.right, strokeAlign, color),
      bottom: generateBorderSideCode(stroke.bottom, strokeAlign, color),
    });
  }
};

const generateBorderSideCode = (
  width: number,
  strokeAlign: string,
  color: string,
): string => {
  if (width === 0) return ""; // Omitted sides default to BorderSide.none.
  return generateWidgetCode("BorderSide", {
    width,
    strokeAlign: strokeAlign,
    color: color,
  });
};
