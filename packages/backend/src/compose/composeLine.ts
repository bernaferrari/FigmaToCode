import { numberToFixedString as num } from "../common/numToAutoFixed";
import { retrieveTopFill } from "../common/retrieveFill";
import type { NormalizedNode } from "../normalizedNode";
import { composePaint } from "./builderImpl/composeColor";
import { composeSize } from "./builderImpl/composeSize";

export function composeLine(node: NormalizedNode<"LINE">): string {
  const modifier = [
    "Modifier",
    composeSize({ ...node, height: 0, layoutSizingVertical: "FIXED" }),
  ]
    .filter(Boolean)
    .join(".");
  const stroke = retrieveTopFill(node.strokes);
  const paint = stroke && composePaint(stroke);
  const weight = node.strokeWeight;
  if (!stroke || !paint || typeof weight !== "number" || weight <= 0)
    return `Spacer(modifier = ${modifier})`;

  const args = [
    `${stroke.type === "SOLID" ? "color" : "brush"} = ${paint}`,
    "start = Offset.Zero",
    "end = Offset(size.width, 0f)",
    `strokeWidth = ${num(weight)}.dp.toPx()`,
  ];
  if (node.opacity != null && node.opacity !== 1)
    args.push(`alpha = ${node.opacity}f`);

  const dashes = node.dashPattern ?? [];
  if (dashes.some((length) => length > 0)) {
    // Android requires an even number of intervals.
    const even = dashes.length % 2 ? [...dashes, ...dashes] : dashes;
    const intervals = even.map((length) => `${length}.dp.toPx()`).join(", ");
    args.push(
      `pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(${intervals}))`,
    );
  }
  return `Spacer(modifier = ${modifier}.drawBehind {
    drawLine(
        ${args.join(",\n        ")}
    )
})`;
}
