import { rgbTo8hex } from "../../common/color";
import { numberToFixedString as num } from "../../common/numToAutoFixed";
import { addWarning } from "../../common/commonConversionWarnings";

const blendModes: Partial<Record<BlendMode, string>> = {
  DARKEN: "Darken",
  MULTIPLY: "Multiply",
  COLOR_BURN: "ColorBurn",
  LIGHTEN: "Lighten",
  SCREEN: "Screen",
  LINEAR_DODGE: "Plus",
  COLOR_DODGE: "ColorDodge",
  OVERLAY: "Overlay",
  SOFT_LIGHT: "Softlight",
  HARD_LIGHT: "Hardlight",
  DIFFERENCE: "Difference",
  EXCLUSION: "Exclusion",
  HUE: "Hue",
  SATURATION: "Saturation",
  COLOR: "Color",
  LUMINOSITY: "Luminosity",
};

export function composeShadows(effects: readonly Effect[], shape: string) {
  const outer: string[] = [];
  const inner: string[] = [];
  for (const effect of effects) {
    if (
      effect.visible === false ||
      (effect.type !== "DROP_SHADOW" && effect.type !== "INNER_SHADOW")
    )
      continue;
    const args = [
      `radius = ${num(effect.radius)}.dp`,
      `color = Color(0x${rgbTo8hex(effect.color, effect.color.a).toUpperCase()})`,
      `spread = ${num(effect.spread ?? 0)}.dp`,
      `offset = DpOffset(${num(effect.offset.x)}.dp, ${num(effect.offset.y)}.dp)`,
    ];
    const mode = blendModes[effect.blendMode];
    if (mode) args.push(`blendMode = BlendMode.${mode}`);
    else if (effect.blendMode === "LINEAR_BURN")
      addWarning(
        "Compose approximates linear burn shadows with normal blending",
      );
    // Qualify Shadow so screens without shadow effects can use earlier versions of Compose UI.
    const params = `shape = ${shape}, shadow = androidx.compose.ui.graphics.shadow.Shadow(${args.join(", ")})`;
    if (effect.type === "DROP_SHADOW") outer.push(`dropShadow(${params})`);
    else inner.push(`innerShadow(${params})`);
  }
  return { outer, inner };
}
