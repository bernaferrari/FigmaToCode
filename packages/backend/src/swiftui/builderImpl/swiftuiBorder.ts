import type { NormalizedNode } from "../../normalizedNode";
import {
  commonStroke,
  lineCap,
  miterLimit,
  unevenSquareStroke,
} from "../../common/commonStroke";
import { numberToFixedString as num } from "../../common/numToAutoFixed";
import { swiftuiGradient, swiftUISolidColor } from "./swiftuiColor";
import { SwiftUIElement } from "./swiftuiParser";
import { SwiftUIModifier } from "types";
import type { ShapeOutline } from "../../common/shapeOutline";

/** Paint strokes in overlays so they do not change the layer’s measured size. */
export const swiftuiBorder = (
  node: NormalizedNode,
  shape: string,
  outline?: ShapeOutline,
): string[] | null => {
  const widths = commonStroke(node);
  if (!widths) return null;
  const width =
    "all" in widths
      ? widths.all
      : Math.max(widths.left, widths.top, widths.right, widths.bottom);
  if (!width) return null;

  const dashes = ("dashPattern" in node && node.dashPattern) || [];
  const outlineAlignment = outline && !outline.strokeOnly && node.strokeAlign;
  const clipInside = outlineAlignment === "INSIDE";
  const clipOutside = outlineAlignment === "OUTSIDE";
  const strokeWidth = num(clipInside || clipOutside ? width * 2 : width);
  const cap = node.type === "LINE" || outline ? lineCap(node) : undefined;
  const join = outline && node.strokeJoin;
  const limit = outline && miterLimit(node);
  const style = [
    cap && `lineCap: .${cap.toLowerCase()}`,
    join && `lineJoin: .${join.toLowerCase()}`,
    limit && `miterLimit: ${num(limit)}`,
    dashes.some((length) => length > 0) && `dash: [${dashes.join(", ")}]`,
  ].filter(Boolean);
  const strokeStyle = style.length
    ? `style: StrokeStyle(lineWidth: ${strokeWidth}, ${style.join(", ")})`
    : `lineWidth: ${strokeWidth}`;
  const uneven = unevenSquareStroke(node);
  return node.strokes.flatMap((stroke) => {
    const color =
      "gradientStops" in stroke
        ? swiftuiGradient(stroke)
        : swiftUISolidColor(stroke);
    if (!color) return [];
    if (uneven) {
      const { inside, outside } = uneven;
      return [
        `GeometryReader { geometry in
  let width = geometry.size.width
  let height = geometry.size.height
  Path { path in
    path.addRect(CGRect(x: ${num(-outside.left)}, y: ${num(-outside.top)}, width: width + ${num(outside.left + outside.right)}, height: height + ${num(outside.top + outside.bottom)}))
    let innerWidth = width - ${num(inside.left + inside.right)}
    let innerHeight = height - ${num(inside.top + inside.bottom)}
    if innerWidth > 0 && innerHeight > 0 {
      path.addRect(CGRect(x: ${num(inside.left)}, y: ${num(inside.top)}, width: innerWidth, height: innerHeight))
    }
  }
  .fill(${color}, style: FillStyle(eoFill: true))
}
.allowsHitTesting(false)`,
      ];
    }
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
    const border = new SwiftUIElement(shape)
      .addModifier(outline ? [null, null] : strokeInset(node, width))
      .addModifier(modifier);
    const fill = `${shape}.fill(.white${outline?.evenOdd ? ", style: FillStyle(eoFill: true)" : ""})`;
    if (clipInside) border.addModifier(["mask", fill]);
    if (clipOutside) {
      border
        .addModifier(["overlay", `${fill}.blendMode(.destinationOut)`])
        .addModifier(["compositingGroup", ""]);
    }
    return [border.toString()];
  });
};

const strokeInset = (
  node: NormalizedNode,
  width: number,
): [string, string | null] => {
  switch (node.strokeAlign) {
    case "INSIDE":
      return ["inset", `by: ${num(width / 2)}`];
    case "OUTSIDE":
      return ["inset", `by: -${num(width / 2)}`];
    default:
      return ["inset", null];
  }
};
