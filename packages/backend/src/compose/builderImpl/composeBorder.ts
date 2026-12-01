import type { NormalizedNode } from "../../normalizedNode";
import { commonStroke } from "../../common/commonStroke";
import { numberToFixedString } from "../../common/numToAutoFixed";
import { retrieveTopFill } from "../../common/retrieveFill";
import { addWarning } from "../../common/commonConversionWarnings";
import { composePaint } from "./composeColor";

export function composeBorder(
  node: NormalizedNode,
  shape?: string | null,
): string {
  const fill = retrieveTopFill(node.strokes);
  const stroke = commonStroke(node);
  if (!fill || !stroke) return "";

  const paint = composePaint(fill);
  const width =
    "all" in stroke
      ? stroke.all
      : Math.max(stroke.left, stroke.top, stroke.right, stroke.bottom);
  if (!width || !paint) return "";
  if (node.strokeAlign === "OUTSIDE")
    addWarning("Compose draws borders inside the shape");

  const paintArg = fill.type === "SOLID" ? "color" : "brush";
  return `border(width = ${numberToFixedString(width)}.dp, ${paintArg} = ${paint}, shape = ${shape || "RectangleShape"})`;
}
