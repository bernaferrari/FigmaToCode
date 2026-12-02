import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import {
  commonLetterSpacing,
  commonLineHeight,
  textRunLineHeight,
  textLineLimit,
  textUsesEllipsis,
} from "../common/commonTextHeightSpacing";
import { numberToFixedString } from "../common/numToAutoFixed";
import { composePaint } from "./builderImpl/composeColor";
import { composeSize } from "./builderImpl/composeSize";
import { retrieveTopFill } from "../common/retrieveFill";
import { indentString } from "../common/indentString";

// Cache static mappings for performance
const FONT_WEIGHT_MAP: Record<number, string> = {
  100: "Thin",
  200: "ExtraLight",
  300: "Light",
  400: "Normal",
  500: "Medium",
  600: "SemiBold",
  700: "Bold",
  800: "ExtraBold",
  900: "Black",
};

const TEXT_ALIGN_MAP: Record<string, string> = {
  LEFT: "Left",
  CENTER: "Center",
  RIGHT: "Right",
  JUSTIFIED: "Justify",
};

export const composeRichTextImports = `import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle`;

export function composeText(node: NormalizedNode<"TEXT">): string {
  const runs = node.styledTextSegments ?? [];
  const rich = runs.length > 1;
  const run = runs.length === 1 ? runs[0] : undefined;
  const literal = rich
    ? richText(runs)
    : kotlinString(run ? displayText(run) : node.characters || "");
  const args = [`text = ${literal}`, ...paragraphStyle(node, run)];
  if (!rich) args.push(...characterStyle(run ?? node));
  return `Text(\n${indentString(args.join(",\n"), 4)}\n)`;
}

function displayText(run: NormalizedTextSegment) {
  if (run.textCase === "UPPER") return run.characters.toUpperCase();
  if (run.textCase === "LOWER") return run.characters.toLowerCase();
  return run.characters;
}

function kotlinString(text: string) {
  // Kotlin regular strings accept JSON escapes except form feed, and interpolate '$'.
  return JSON.stringify(text)
    .replace(/\$/g, "\\$")
    .replace(/\\(\\|f)/g, (escape, char) =>
      char === "f" ? "\\u000c" : escape,
    );
}

function richText(runs: NormalizedTextSegment[]) {
  const spans = runs.map((run) => {
    const append = `append(${kotlinString(displayText(run))})`;
    const style = characterStyle(run);
    return style.length
      ? `withStyle(SpanStyle(\n${indentString(style.join(",\n"), 4)}\n)) {\n    ${append}\n}`
      : append;
  });
  return `buildAnnotatedString {\n${indentString(spans.join("\n"), 4)}\n}`;
}

function paragraphStyle(
  node: NormalizedNode<"TEXT">,
  run: NormalizedTextSegment | undefined,
): string[] {
  const styles: string[] = [];

  const size = composeSize(node);
  if (size) {
    const align =
      node.textAlignVertical === "CENTER"
        ? "CenterVertically"
        : node.textAlignVertical === "BOTTOM"
          ? "Bottom"
          : "";
    const alignment = align ? `.wrapContentHeight(Alignment.${align})` : "";
    styles.push(`modifier = Modifier.${size}${alignment}`);
  }
  const limit = textLineLimit(node);
  if (limit) styles.push(`maxLines = ${limit}`);
  if (textUsesEllipsis(node)) styles.push("overflow = TextOverflow.Ellipsis");

  const fontSize = node.fontSize;
  const height = run
    ? textRunLineHeight(node, run)
    : typeof node.lineHeight === "object" && typeof fontSize === "number"
      ? commonLineHeight(node.lineHeight, fontSize)
      : node.lineHeightPx;
  if (height && height > 0)
    styles.push(`lineHeight = ${numberToFixedString(height)}.sp`);

  // Text align
  if (node.textAlignHorizontal !== "LEFT") {
    const alignment = TEXT_ALIGN_MAP[node.textAlignHorizontal];
    if (alignment) {
      styles.push(`textAlign = TextAlign.${alignment}`);
    }
  }

  return styles;
}

function characterStyle(
  source: NormalizedTextSegment | NormalizedNode<"TEXT">,
) {
  const styles: string[] = [];
  const fontSize = source.fontSize;
  const weight = source.fontWeight;
  const fontName = source.fontName;
  if (typeof fontSize === "number" && fontSize > 0)
    styles.push(`fontSize = ${numberToFixedString(fontSize)}.sp`);
  if (
    typeof weight === "number" &&
    Number.isInteger(weight) &&
    weight >= 1 &&
    weight <= 1000
  ) {
    const named = FONT_WEIGHT_MAP[weight];
    styles.push(
      `fontWeight = ${named ? "FontWeight." + named : `FontWeight(${weight})`}`,
    );
  }
  if (typeof fontName === "object" && /italic|oblique/i.test(fontName.style))
    styles.push("fontStyle = FontStyle.Italic");

  const fill = retrieveTopFill(source.fills);
  if (fill?.type === "SOLID") styles.push(`color = ${composePaint(fill)}`);

  const letterSpacing = source.letterSpacing;
  if (
    typeof letterSpacing === "object" &&
    letterSpacing.value !== 0 &&
    typeof fontSize === "number"
  ) {
    const spacing = commonLetterSpacing(letterSpacing, fontSize);
    styles.push(`letterSpacing = ${numberToFixedString(spacing)}.sp`);
  }
  // Text decoration
  const decoration = source.textDecoration;
  if (decoration === "UNDERLINE") {
    styles.push(`textDecoration = TextDecoration.Underline`);
  } else if (decoration === "STRIKETHROUGH") {
    styles.push(`textDecoration = TextDecoration.LineThrough`);
  }

  return styles;
}
