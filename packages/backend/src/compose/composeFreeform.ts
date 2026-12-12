import {
  freeformPlacement,
  stretchFreeformChild,
} from "../common/freeformLayout";
import { indentString } from "../common/indentString";
import { pathNumber } from "../common/shapeOutline";
import type { NormalizedFrame, NormalizedNode } from "../normalizedNode";

export function composeFreeformChild(
  frame: NormalizedFrame,
  child: NormalizedNode,
  render: (node: NormalizedNode) => string,
): string | undefined {
  const plan = freeformPlacement(child, frame);
  if (!plan.x.size && !plan.y.size) return;
  return composePlacedChild(child, plan, render);
}

export function composePlacedChild(
  child: NormalizedNode,
  plan: ReturnType<typeof freeformPlacement>,
  render: (node: NormalizedNode) => string,
  grid = false,
): string {
  const body = render(stretchFreeformChild(child, plan));
  if (!body) return "";
  const expression = (
    { fraction, offset }: typeof plan.x.origin,
    extent: string,
  ) => `${extent} * ${pathNumber(fraction)}f + ${pathNumber(offset)}.dp.toPx()`;
  const bounds = (
    axis: "Width" | "Height",
    size: typeof plan.x.size,
    fills: boolean,
  ) => {
    if (!size)
      return `max${axis} = ${fills ? (grid ? `frame${axis}` : `constraints.max${axis}`) : "androidx.compose.ui.unit.Constraints.Infinity"}`;
    const local = axis.toLowerCase();
    return `min${axis} = ${local}, max${axis} = ${local}`;
  };
  const width = grid ? "frameWidth" : "constraints.maxWidth";
  const height = grid ? "frameHeight" : "constraints.maxHeight";
  const sizes = (["Width", "Height"] as const)
    .map((axis) => {
      const size = (axis === "Width" ? plan.x : plan.y).size;
      return size
        ? `    val ${axis.toLowerCase()} = kotlin.math.round(${expression(size, axis === "Width" ? width : height)}).toInt().coerceAtLeast(0)`
        : "";
    })
    .filter(Boolean)
    .join("\n");
  return `androidx.compose.ui.layout.Layout(
    modifier = Modifier.matchParentSize(),
    content = {
${indentString(body, 8)}
    }
) { measurables, constraints ->
${
  grid
    ? `    // Positioned children should contribute no size during Grid's intrinsic queries.
    if (!constraints.hasBoundedWidth || !constraints.hasBoundedHeight) return@Layout layout(0, 0) {}
    val frameWidth = if (gridConstraints.hasFixedWidth) gridConstraints.maxWidth else constraints.maxWidth
    val frameHeight = if (gridConstraints.hasFixedHeight) gridConstraints.maxHeight else constraints.maxHeight
`
    : ""
}${sizes}
    val child = measurables.first().measure(androidx.compose.ui.unit.Constraints(
        ${bounds("Width", plan.x.size, child.layoutSizingHorizontal === "FILL")},
        ${bounds("Height", plan.y.size, child.layoutSizingVertical === "FILL")}
    ))
    layout(constraints.maxWidth, constraints.maxHeight) {
        child.place(
            kotlin.math.round(${expression(plan.x.origin, width)} - child.width * ${plan.x.anchor}f).toInt(),
            kotlin.math.round(${expression(plan.y.origin, height)} - child.height * ${plan.y.anchor}f).toInt()
        )
    }
}`;
}
