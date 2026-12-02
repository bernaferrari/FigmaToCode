import type { NormalizedNode } from "../../normalizedNode";
import { rgbTo8hex } from "../../common/color";
import {
  generateWidgetCode,
  numberToFixedString,
} from "../../common/numToAutoFixed";
import { indentStringFlutter } from "../../common/indentString";

export const flutterShadow = (
  node: NormalizedNode,
  target: "box" | "text" = "box",
): string => {
  const shadows = node.effects
    .filter(
      (effect): effect is DropShadowEffect =>
        effect.type === "DROP_SHADOW" && effect.visible !== false,
    )
    .map((effect) =>
      generateWidgetCode(target === "box" ? "BoxShadow" : "Shadow", {
        color: `Color(0x${rgbTo8hex(effect.color, effect.color.a).toUpperCase()})`,
        blurRadius: numberToFixedString(effect.radius),
        offset: `Offset(${numberToFixedString(effect.offset.x)}, ${numberToFixedString(effect.offset.y)})`,
        spreadRadius:
          target === "box" ? numberToFixedString(effect.spread ?? 0) : "",
      }),
    );
  return shadows.length
    ? `[\n${indentStringFlutter(shadows.join(",\n"))}\n]`
    : "";
};
