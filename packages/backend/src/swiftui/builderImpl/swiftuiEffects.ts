import type { NormalizedNode } from "../../normalizedNode";
import { numberToFixedString } from "../../common/numToAutoFixed";
import type { SwiftUIModifier } from "types";
import { swiftuiRGBAColor } from "./swiftuiColor";

export function swiftuiEffects(node: NormalizedNode): SwiftUIModifier[] {
  const modifiers: SwiftUIModifier[] = [];
  for (const effect of node.effects) {
    if (effect.visible === false) continue;
    if (effect.type === "LAYER_BLUR" && effect.radius > 0) {
      modifiers.push(["blur", `radius: ${numberToFixedString(effect.radius)}`]);
    } else if (effect.type === "DROP_SHADOW") {
      const args = [
        `color: ${swiftuiRGBAColor(effect.color)}`,
        `radius: ${numberToFixedString(effect.radius)}`,
        `x: ${numberToFixedString(effect.offset.x)}`,
        `y: ${numberToFixedString(effect.offset.y)}`,
      ];
      modifiers.push(["shadow", args.join(", ")]);
    }
  }
  return modifiers;
}
