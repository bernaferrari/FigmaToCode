import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
export const commonLineHeight = (
  lineHeight: LineHeight,
  fontSize: number,
): number => {
  switch (lineHeight.unit) {
    case "AUTO":
      return 0;
    case "PIXELS":
      return lineHeight.value;
    case "PERCENT":
      return (fontSize * lineHeight.value) / 100;
  }
};

export const commonLetterSpacing = (
  letterSpacing: LetterSpacing,
  fontSize: number,
): number => {
  switch (letterSpacing.unit) {
    case "PIXELS":
      return letterSpacing.value;
    case "PERCENT":
      return (fontSize * letterSpacing.value) / 100;
  }
};

// Figma rounds a font's automatic line box to whole design pixels per line.
// The REST paragraph metric belongs to the base font, not every mixed-font run.
export function textRunLineHeight(
  node: NormalizedNode<"TEXT">,
  run: NormalizedTextSegment,
) {
  if (run.lineHeight.unit !== "AUTO")
    return commonLineHeight(run.lineHeight, run.fontSize);
  const base = node.styledTextSegments?.[0];
  return node.lineHeightPx &&
    base?.fontSize === run.fontSize &&
    base.fontName.family === run.fontName.family
    ? Math.round(node.lineHeightPx)
    : undefined;
}

export function textLineLimit(node: NormalizedNode<"TEXT">) {
  return node.textTruncation !== "DISABLED" &&
    node.maxLines &&
    node.maxLines > 0
    ? node.maxLines
    : undefined;
}

export function textUsesEllipsis(node: NormalizedNode<"TEXT">) {
  return (
    node.textTruncation === "ENDING" ||
    (node.textTruncation == null && node.textAutoResize === "TRUNCATE") ||
    textLineLimit(node) !== undefined
  );
}
