import type { NormalizedNode } from "../../normalizedNode";
import {
  commonStroke,
  lineCap,
  miterLimit,
  unevenSquareStroke,
} from "../../common/commonStroke";
import { numberToFixedString as num } from "../../common/numToAutoFixed";
import { retrieveTopFill } from "../../common/retrieveFill";
import { composePaint } from "./composeColor";
import { shapeOutline } from "../../common/shapeOutline";
import { composePathCommands } from "./composeOutline";
import { indentString } from "../../common/indentString";

export function composeBorder(
  node: NormalizedNode,
  shape?: string | null,
): string {
  const fill = retrieveTopFill(node.strokes);
  const stroke = commonStroke(node);
  if (!fill || !stroke) return "";

  const paint = composePaint(fill);
  if (!paint) return "";
  const paintArg = fill.type === "SOLID" ? "color" : "brush";
  const uneven = unevenSquareStroke(node);
  if (uneven) {
    const { inside, outside } = uneven;
    const px = (value: number) => `${num(value)}.dp.toPx()`;
    return `drawWithContent {
    drawContent()
    val innerLeft = ${px(inside.left)}
    val innerTop = ${px(inside.top)}
    val innerRight = size.width - ${px(inside.right)}
    val innerBottom = size.height - ${px(inside.bottom)}
    val border = androidx.compose.ui.graphics.Path().apply {
        fillType = androidx.compose.ui.graphics.PathFillType.EvenOdd
        addRect(Rect(${px(-outside.left)}, ${px(-outside.top)}, size.width + ${px(outside.right)}, size.height + ${px(outside.bottom)}))
        if (innerRight > innerLeft && innerBottom > innerTop) {
            addRect(Rect(innerLeft, innerTop, innerRight, innerBottom))
        }
    }
    drawPath(border, ${paintArg} = ${paint})
}`;
  }
  const width =
    "all" in stroke
      ? stroke.all
      : Math.max(stroke.left, stroke.top, stroke.right, stroke.bottom);
  if (!width) return "";
  const outline = shapeOutline(node);
  if (
    outline ||
    node.strokeAlign === "OUTSIDE" ||
    node.strokeAlign === "CENTER"
  ) {
    const align = outline?.strokeOnly
      ? "CENTER"
      : (node.strokeAlign ?? "INSIDE");
    const clip = align === "INSIDE" ? "Intersect" : "Difference";
    const clipNeeded = align !== "CENTER";
    const path = outline
      ? composePathCommands(outline)
      : `when (val outline = ${shape || "RectangleShape"}.createOutline(size, layoutDirection, this@drawWithContent)) {
    is androidx.compose.ui.graphics.Outline.Rectangle -> addRect(outline.rect)
    is androidx.compose.ui.graphics.Outline.Rounded -> addRoundRect(outline.roundRect)
    is androidx.compose.ui.graphics.Outline.Generic -> addPath(outline.path)
}`;
    const dashes =
      "dashPattern" in node && node.dashPattern?.some((value) => value > 0)
        ? node.dashPattern
        : [];
    const even = dashes.length % 2 ? [...dashes, ...dashes] : dashes;
    const dash = even.length
      ? `, pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(${even.map((value) => `${num(value)}.dp.toPx()`).join(", ")}))`
      : "";
    const cap = outline && lineCap(node);
    const join = node.strokeJoin;
    const limit = miterLimit(node);
    const strokeStyle = [
      cap &&
        `cap = androidx.compose.ui.graphics.StrokeCap.${cap[0]}${cap.slice(1).toLowerCase()}`,
      join &&
        `join = androidx.compose.ui.graphics.StrokeJoin.${join[0]}${join.slice(1).toLowerCase()}`,
      limit && `miter = ${num(limit)}f`,
    ]
      .filter(Boolean)
      .map((value) => `, ${value}`)
      .join("");
    return `drawWithContent {
    drawContent()
    val border = androidx.compose.ui.graphics.Path().apply {
${indentString(path, 8)}
    }
${clipNeeded ? `    drawContext.canvas.save()\n    drawContext.canvas.clipPath(border, androidx.compose.ui.graphics.ClipOp.${clip})\n` : ""}    drawPath(border, ${paintArg} = ${paint}, style = androidx.compose.ui.graphics.drawscope.Stroke(width = ${num(width * (clipNeeded ? 2 : 1))}.dp.toPx()${strokeStyle}${dash}))${clipNeeded ? "\n    drawContext.canvas.restore()" : ""}
}`;
  }

  return `border(width = ${num(width)}.dp, ${paintArg} = ${paint}, shape = ${shape || "RectangleShape"})`;
}
