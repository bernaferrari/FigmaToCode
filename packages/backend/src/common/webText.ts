import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import { titleCaseRun } from "./textCase";
import { numberToFixedString as num } from "./numToAutoFixed";

export function webTextShadow(node: NormalizedNode<"TEXT">): string {
  return node.effects
    .filter(
      (effect): effect is DropShadowEffect =>
        effect.type === "DROP_SHADOW" && effect.visible !== false,
    )
    .map(({ offset, radius, color }) => {
      const rgb = [color.r, color.g, color.b].map((component) =>
        Math.round(component * 255),
      );
      return `${num(offset.x)}px ${num(offset.y)}px ${num(radius)}px rgba(${rgb.join(",")},${color.a})`;
    })
    .join(", ");
}

export function webTextContent(
  node: NormalizedNode<"TEXT">,
  run: NormalizedTextSegment,
): string {
  if (run.textCase !== "TITLE" && run.textCase !== "SMALL_CAPS_FORCED")
    return run.characters;
  return titleCaseRun(node.characters, run);
}

export function webSmallCaps(textCase: TextCase): string {
  if (textCase === "SMALL_CAPS") return "all-small-caps";
  if (textCase === "SMALL_CAPS_FORCED") return "small-caps";
  return "";
}

export function textNeedsPreservedSpaces(characters: string) {
  return / {2}|\t|^ | $/m.test(characters);
}

export function webTextAlignment(alignment: TextNode["textAlignHorizontal"]) {
  return {
    LEFT: "left",
    CENTER: "center",
    RIGHT: "right",
    JUSTIFIED: "justify",
  }[alignment];
}

export function webTextTag(features: Record<string, boolean>) {
  if (features.SUBS) return "sub";
  if (features.SUPS) return "sup";
  return "span";
}
