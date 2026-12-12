import { numberToFixedString as num } from "../common/numToAutoFixed";
import { retrieveTopFill } from "../common/retrieveFill";
import type { NormalizedNode } from "../normalizedNode";
import { composePaint } from "./builderImpl/composeColor";
import { composeSize } from "./builderImpl/composeSize";
import { lineCap } from "../common/commonStroke";
import { composeModifier, composeSpacer } from "./composeLayout";

export function composeLine(node: NormalizedNode<"LINE">): string {
  const modifiers = composeSize({
    ...node,
    height: 0,
    layoutSizingVertical: "FIXED",
  });
  const stroke = retrieveTopFill(node.strokes);
  const paint = stroke && composePaint(stroke);
  const weight = node.strokeWeight;
  if (!stroke || !paint || typeof weight !== "number" || weight <= 0)
    return composeSpacer(composeModifier(modifiers));

  const args = [
    `${stroke.type === "SOLID" ? "color" : "brush"} = ${paint}`,
    "start = Offset.Zero",
    "end = Offset(size.width, 0f)",
    `strokeWidth = ${num(weight)}.dp.toPx()`,
  ];
  if (node.opacity != null && node.opacity !== 1)
    args.push(`alpha = ${node.opacity}f`);
  const cap = lineCap(node);
  if (cap)
    args.push(
      `cap = androidx.compose.ui.graphics.StrokeCap.${cap === "ROUND" ? "Round" : "Square"}`,
    );

  const dashes = node.dashPattern ?? [];
  if (dashes.some((length) => length > 0)) {
    // Android requires an even number of intervals.
    const even = dashes.length % 2 ? [...dashes, ...dashes] : dashes;
    const intervals = even.map((length) => `${length}.dp.toPx()`).join(", ");
    args.push(
      `pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(${intervals}))`,
    );
  }
  modifiers.push(`drawBehind {
    drawLine(
        ${args.join(",\n        ")}
    )
}`);
  return composeSpacer(composeModifier(modifiers));
}
