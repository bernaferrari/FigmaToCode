import type { NormalizedNode } from "../normalizedNode";
import { isAbsoluteChild } from "../common/autoLayoutLayers";
import { indentString } from "../common/indentString";
import { numberToFixedString as num } from "../common/numToAutoFixed";
import { composeLayout } from "./composeLayout";

// One measuring child per native flow slot keeps weights, wrap breaks and
// baselines intact. Its floating siblings use the original frame's coordinates.
export function composeLayeredFlow(
  children: NormalizedNode[],
  reverse: boolean,
  render: (child: NormalizedNode) => string,
  slot: (child: NormalizedNode, content: string) => string,
  flow: (content: string, rulerModifier: string) => string,
): string {
  const groups: {
    anchor: NormalizedNode;
    views: string[];
    anchorIndex: number;
  }[] = [];
  let views: string[] = [];
  for (const child of children) {
    const content = render(child);
    if (isAbsoluteChild(child)) {
      const args = [`${num(child.x)}.dp`, `${num(child.y)}.dp`];
      if (child.layoutSizingHorizontal === "FILL")
        args.push("fillWidth = true");
      if (child.layoutSizingVertical === "FILL") args.push("fillHeight = true");
      views.push(
        composeLayout("Box", content, {
          modifier: `Modifier.atFrameOffset(${args.join(", ")})`,
          contentAlignment: "AbsoluteAlignment.TopLeft",
        }),
      );
    } else {
      if (groups.length) views = [];
      groups.push({ anchor: child, views, anchorIndex: views.length });
      views.push(content);
    }
  }
  const content = groups
    .map(({ anchor, views, anchorIndex }) => {
      if (views.length === 1) return slot(anchor, views[0]);
      views[anchorIndex] = composeLayout("Box", views[anchorIndex], {
        propagateMinConstraints: "true",
      });
      const index = reverse ? views.length - 1 - anchorIndex : anchorIndex;
      return slot(
        anchor,
        composeLayout(
          "LayerSlot",
          (reverse ? views.reverse() : views).join("\n"),
          {
            anchorIndex: String(index),
          },
        ),
      );
    })
    .join("\n");
  return `with(remember { FigmaLayerScope() }) {\n${indentString(flow(content, ".frameRulers()"), 4)}\n}`;
}

const layerScope = `class FigmaLayerScope {
    private val left = VerticalRuler()
    private val right = VerticalRuler()
    private val top = HorizontalRuler()
    private val bottom = HorizontalRuler()

    fun Modifier.frameRulers() = layout { measurable, constraints ->
        val child = measurable.measure(constraints)
        layout(child.width, child.height, rulers = {
            left provides 0f
            top provides 0f
            right provides child.width.toFloat()
            bottom provides child.height.toFloat()
        }) { child.place(0, 0) }
    }

    fun Modifier.atFrameOffset(x: Dp, y: Dp, fillWidth: Boolean = false, fillHeight: Boolean = false) =
        layout { measurable, slot ->
            val fixed = if (fillWidth || fillHeight) null else measurable.measure(Constraints())
            layout(slot.maxWidth, slot.maxHeight) {
                val originX = left.current(0f)
                val originY = top.current(0f)
                val child = fixed ?: measurable.measure(Constraints(
                    maxWidth = if (fillWidth) (right.current(originX) - originX).roundToInt().coerceAtLeast(0) else Constraints.Infinity,
                    maxHeight = if (fillHeight) (bottom.current(originY) - originY).roundToInt().coerceAtLeast(0) else Constraints.Infinity
                ))
                child.place((originX + x.toPx()).roundToInt(), (originY + y.toPx()).roundToInt())
            }
        }
    @Composable
    fun LayerSlot(anchorIndex: Int, content: @Composable () -> Unit) {
        Layout(content = content) { children, constraints ->
            val anchor = children[anchorIndex].measure(constraints)
            val slot = Constraints.fixed(anchor.width, anchor.height)
            val layers = children.mapIndexed { i, child -> if (i == anchorIndex) anchor else child.measure(slot) }
            val baselines = mapOf<AlignmentLine, Int>(FirstBaseline to anchor[FirstBaseline], LastBaseline to anchor[LastBaseline])
            layout(anchor.width, anchor.height, baselines) {
                layers.forEach { it.place(0, 0) }
            }
        }
    }
}`;

// Keep helper names local so separately exported screens can share a Kotlin package.
export function withLayerScope(content: string) {
  return `run {\n${indentString(layerScope + "\n" + content, 4)}\n}`;
}

export const layeredFlowImports = `import androidx.compose.runtime.remember
import androidx.compose.ui.layout.AlignmentLine
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.LastBaseline
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.HorizontalRuler
import androidx.compose.ui.layout.VerticalRuler
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import kotlin.math.roundToInt`;
