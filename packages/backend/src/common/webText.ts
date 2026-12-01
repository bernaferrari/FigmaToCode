import type { NormalizedNode } from "../normalizedNode";

export function textLineLimit(node: NormalizedNode<"TEXT">) {
  return node.textTruncation !== "DISABLED" &&
    node.maxLines &&
    node.maxLines > 0
    ? node.maxLines
    : undefined;
}

export function textNeedsPreservedSpaces(characters: string) {
  return / {2}|\t|^ | $/m.test(characters);
}

export function webTextTag(features: Record<string, boolean>) {
  if (features.SUBS) return "sub";
  if (features.SUPS) return "sup";
  return "span";
}
