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
