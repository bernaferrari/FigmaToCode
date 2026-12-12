import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import { nodeSize } from "./nodeWidthHeight";
import { fontVariations } from "./fontVariations";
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
    base.fontName.family === run.fontName.family &&
    base.fontName.style === run.fontName.style &&
    base.fontWeight === run.fontWeight &&
    (base === run ||
      JSON.stringify(fontVariations(base.fontName)) ===
        JSON.stringify(fontVariations(run.fontName)))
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

export function textLinesThatFit(node: NormalizedNode<"TEXT">) {
  const { height: boxHeight } = nodeSize(node);
  const height =
    typeof boxHeight === "number"
      ? Math.min(boxHeight, node.maxHeight ?? boxHeight)
      : node.maxHeight;
  if (height == null || height <= 0) return;
  let lineHeight = 0;
  for (const run of node.styledTextSegments ?? [])
    lineHeight = Math.max(
      lineHeight,
      textRunLineHeight(node, run) || run.fontSize * 1.2,
    );
  if (lineHeight > 0)
    return Math.max(1, Math.floor((height + 0.01) / lineHeight));
}

export function exportedTextLineLimit(node: NormalizedNode<"TEXT">) {
  if (!textUsesEllipsis(node)) return;
  const explicit = textLineLimit(node);
  const fits = textLinesThatFit(node);
  return explicit && fits ? Math.min(explicit, fits) : (explicit ?? fits);
}

/** Compose and SwiftUI can measure line boxes against their actual height. A
 * longest-run estimate would truncate earlier paragraphs that use smaller text. */
export function measuredNativeTextLineLimit(node: NormalizedNode<"TEXT">) {
  const [first, ...rest] = node.styledTextSegments ?? [];
  if (
    first &&
    rest.some(
      (run) =>
        run.fontSize !== first.fontSize ||
        textRunLineHeight(node, run) !== textRunLineHeight(node, first),
    )
  )
    return textLineLimit(node);
  return exportedTextLineLimit(node);
}
