import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import { textRunLineHeight } from "./commonTextHeightSpacing";
import { nativeTextCase } from "./textCase";

export function nativeParagraphs(node: NormalizedNode<"TEXT">) {
  const segments = node.styledTextSegments ?? [];
  const first = segments[0];
  if (!first) return;
  if (!hasNativeParagraphFormatting(segments)) {
    if (segments.length < 2 || !node.characters.includes("\n")) return;
    const lineHeight = textRunLineHeight(node, first);
    const wrap = first.textWrapStyle ?? "AUTO";
    if (
      !segments.some(
        (segment) =>
          (segment.textWrapStyle ?? "AUTO") !== wrap ||
          textRunLineHeight(node, segment) !== lineHeight,
      )
    )
      return;
  }

  const paragraphs: {
    formatIndex: number;
    fragments: { index: number; text: string }[];
  }[] = [];
  let fragments: (typeof paragraphs)[number]["fragments"] = [];
  segments.forEach((run, index) => {
    const lines = nativeTextCase(node.characters, run).split(/\r?\n/);
    lines.forEach((text, line) => {
      if (text) fragments.push({ index, text });
      if (line === lines.length - 1) return;
      paragraphs.push({
        formatIndex: fragments[0]?.index ?? index,
        fragments,
      });
      fragments = [];
    });
  });
  paragraphs.push({
    formatIndex: fragments[0]?.index ?? segments.length - 1,
    fragments,
  });

  const ordered = new Map<number, number>();
  return paragraphs.map(({ formatIndex, fragments }, index) => {
    const format = segments[formatIndex];
    const type = format.listOptions?.type ?? "NONE";
    const depth = Math.max(0, Math.floor(format.indentation || 0));
    for (const level of ordered.keys())
      if (level > depth) ordered.delete(level);
    const number = (ordered.get(depth) ?? 0) + 1;
    if (type === "ORDERED") ordered.set(depth, number);
    else if (type === "NONE") ordered.clear();
    else ordered.delete(depth);
    const next = segments[paragraphs[index + 1]?.formatIndex];
    const nextList = next?.listOptions?.type;
    const spacing =
      index === paragraphs.length - 1
        ? 0
        : ((type !== "NONE" &&
          nextList &&
          nextList !== "NONE" &&
          (nextList === type || next.indentation > format.indentation)
            ? format.listSpacing
            : format.paragraphSpacing) ?? 0);
    return {
      fragments,
      format,
      formatIndex,
      spacing: Math.max(0, spacing),
      marker:
        type === "ORDERED" ? `${number}. ` : type === "UNORDERED" ? "• " : "",
      depth: type === "NONE" ? 0 : depth,
    };
  });
}

// A single text widget can keep the layer-wide line limit. Keep its marker
// and newline separate from content so neither inherits an interactive link.
export function inlineListRuns(
  paragraphs: NonNullable<ReturnType<typeof nativeParagraphs>>,
) {
  if (!paragraphs.some(({ marker }) => marker)) return;
  return paragraphs.flatMap(({ formatIndex, marker, fragments }, index) => [
    ...(index > 0 ? [{ index: formatIndex, text: "\n", linked: false }] : []),
    ...(marker ? [{ index: formatIndex, text: marker, linked: false }] : []),
    ...fragments.map((fragment) => ({ ...fragment, linked: true })),
  ]);
}

export const hasNativeParagraphFormatting = (
  segments: readonly NormalizedTextSegment[],
) =>
  segments.some(
    (run) =>
      run.paragraphSpacing ||
      run.paragraphIndent ||
      (run.listOptions && run.listOptions.type !== "NONE"),
  );
