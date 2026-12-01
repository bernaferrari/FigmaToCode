export function textNeedsPreservedSpaces(characters: string) {
  return / {2}|\t|^ | $/m.test(characters);
}

export function webTextTag(features: Record<string, boolean>) {
  if (features.SUBS) return "sub";
  if (features.SUPS) return "sup";
  return "span";
}
