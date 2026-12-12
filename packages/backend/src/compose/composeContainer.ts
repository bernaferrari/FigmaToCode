import type { NormalizedNode } from "../normalizedNode";
import { retrieveTopFill } from "../common/retrieveFill";
import { getCommonRadius } from "../common/commonRadius";
import { numberToFixedString as num } from "../common/numToAutoFixed";
import { composeSize } from "./builderImpl/composeSize";
import { composeBorder } from "./builderImpl/composeBorder";
import { composePaint } from "./builderImpl/composeColor";
import { composeShadows } from "./builderImpl/composeShadow";
import { shapeOutline } from "../common/shapeOutline";
import { composePathCommands } from "./builderImpl/composeOutline";
import { indentString } from "../common/indentString";

export function composeShape(node: NormalizedNode): string {
  const outline = shapeOutline(node);
  if (outline)
    return `GenericShape { size, _ ->\n${indentString(composePathCommands(outline), 4)}\n}`;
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

export const composeContainerModifiers = (node: NormalizedNode): string[] => {
  const shape = composeShape(node);
  const { outer, inner } = composeShadows(node.effects, shape);
  const fill = retrieveTopFill(node.fills);
  const paint = fill && !shapeOutline(node)?.strokeOnly && composePaint(fill);
  const background =
    paint &&
    (shape === "RectangleShape"
      ? `background(${paint})`
      : `background(${paint}, shape = ${shape})`);

  return [
    ...composeSize(node),
    ...outer,
    background,
    composeBorder(node, shape),
    ...inner,
    "clipsContent" in node && node.clipsContent && `clip(${shape})`,
  ].filter((call): call is string => Boolean(call));
};
