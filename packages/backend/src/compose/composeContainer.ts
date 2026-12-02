import type { NormalizedNode } from "../normalizedNode";
import { retrieveTopFill } from "../common/retrieveFill";
import { getCommonRadius } from "../common/commonRadius";
import { numberToFixedString as num } from "../common/numToAutoFixed";
import { composeSize } from "./builderImpl/composeSize";
import { composeBorder } from "./builderImpl/composeBorder";
import { composePaint } from "./builderImpl/composeColor";
import { composeShadows } from "./builderImpl/composeShadow";
import { addWarning } from "../common/commonConversionWarnings";

function composeShape(node: NormalizedNode): string {
  if (node.type === "ELLIPSE")
    return "GenericShape { size, _ -> addOval(Rect(Offset.Zero, size)) }";
  const radius = getCommonRadius(node);
  if ("all" in radius)
    return radius.all > 0
      ? `RoundedCornerShape(${num(radius.all)}.dp)`
      : "RectangleShape";
  const corners = [
    radius.topLeft,
    radius.topRight,
    radius.bottomRight,
    radius.bottomLeft,
  ];
  return `AbsoluteRoundedCornerShape(${corners.map((value) => num(value) + ".dp").join(", ")})`;
}

export const composeContainerModifier = (node: NormalizedNode): string => {
  const shape = composeShape(node);
  const { outer, inner } = composeShadows(node.effects, shape);
  const fill = retrieveTopFill(node.fills);
  if (fill?.type === "IMAGE")
    addWarning("Image fills are replaced with placeholders in Compose");
  const paint = fill && composePaint(fill);
  const background =
    paint &&
    (shape === "RectangleShape"
      ? `background(${paint})`
      : `background(${paint}, shape = ${shape})`);

  const modifiers = [
    composeSize(node),
    ...outer,
    background,
    composeBorder(node, shape),
    ...inner,
    "clipsContent" in node && node.clipsContent && `clip(${shape})`,
  ].filter(Boolean);
  return modifiers.length ? `Modifier.${modifiers.join(".")}` : "";
};
