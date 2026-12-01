import type { NormalizedNode } from "../normalizedNode";
import {
  commonLetterSpacing,
  commonLineHeight,
  textRunLineHeight,
  textLineLimit,
} from "../common/commonTextHeightSpacing";
import { numberToFixedString } from "../common/numToAutoFixed";
import { composePaint } from "./builderImpl/composeColor";
import { composeSize } from "./builderImpl/composeSize";
import { retrieveTopFill } from "../common/retrieveFill";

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

export function composeText(node: NormalizedNode<"TEXT">): string {
  const text = node.characters || "";
  const textStyles = getTextStyles(node);

  // Kotlin regular strings accept JSON escapes except form feed, and interpolate '$'.
  const literal = JSON.stringify(text)
    .replace(/\$/g, "\\$")
    .replace(/\\(\\|f)/g, (escape, char) =>
      char === "f" ? "\\u000c" : escape,
    );
  return `Text(
    text = ${literal},
    ${textStyles}
)`;
}

function getTextStyles(node: NormalizedNode<"TEXT">): string {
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
  if (
    limit ||
    node.textTruncation === "ENDING" ||
    (node.textTruncation == null && node.textAutoResize === "TRUNCATE")
  )
    styles.push("overflow = TextOverflow.Ellipsis");

  const run =
    node.styledTextSegments?.length === 1
      ? node.styledTextSegments[0]
      : undefined;
  const fontSize = run?.fontSize ?? node.fontSize;
  const weight = run?.fontWeight ?? node.fontWeight;
  const fontName = run?.fontName ?? node.fontName;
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

  const fill = retrieveTopFill(run?.fills ?? node.fills);
  if (fill?.type === "SOLID") styles.push(`color = ${composePaint(fill)}`);

  const letterSpacing = run?.letterSpacing ?? node.letterSpacing;
  if (
    typeof letterSpacing === "object" &&
    letterSpacing.value !== 0 &&
    typeof fontSize === "number"
  ) {
    const spacing = commonLetterSpacing(letterSpacing, fontSize);
    styles.push(`letterSpacing = ${numberToFixedString(spacing)}.sp`);
  }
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

  // Text decoration
  const decoration = run?.textDecoration ?? node.textDecoration;
  if (decoration === "UNDERLINE") {
    styles.push(`textDecoration = TextDecoration.Underline`);
  } else if (decoration === "STRIKETHROUGH") {
    styles.push(`textDecoration = TextDecoration.LineThrough`);
  }

  return styles.join(",\n    ");
}
