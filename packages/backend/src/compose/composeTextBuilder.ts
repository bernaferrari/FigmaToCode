import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import {
  commonLetterSpacing,
  commonLineHeight,
  textRunLineHeight,
  measuredNativeTextLineLimit,
  textUsesEllipsis,
} from "../common/commonTextHeightSpacing";
import { numberToFixedString } from "../common/numToAutoFixed";
import { composePaint } from "./builderImpl/composeColor";
import { composeSize } from "./builderImpl/composeSize";
import { retrieveTopFill } from "../common/retrieveFill";
import { indentString } from "../common/indentString";
import { composeLayout, composeModifier } from "./composeLayout";
import { nativeFontFeatures, nativeTextCase } from "../common/textCase";
import { designLinkURL } from "../common/textLinks";
import { fontVariations } from "../common/fontVariations";
import { inlineListRuns, nativeParagraphs } from "../common/nativeParagraphs";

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

const ANDROID_GENERIC_FONTS = new Map([
  ["sans-serif", "SansSerif"],
  ["roboto", "SansSerif"],
  ["serif", "Serif"],
  ["noto serif", "Serif"],
  ["monospace", "Monospace"],
  ["cursive", "Cursive"],
]);

export const composeFontImports = `import androidx.compose.ui.text.font.DeviceFontFamilyName
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily`;

export const composeRichTextImports = `import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle`;

function textGradient(run: NormalizedTextSegment) {
  const fill = retrieveTopFill(run.fills);
  if (fill?.type === "GRADIENT_LINEAR" || fill?.type === "GRADIENT_RADIAL")
    return fill;
}

export function usesComposeRichText(
  runs: readonly NormalizedTextSegment[],
): boolean {
  return (
    runs.length > 1 ||
    runs.some(
      (run) =>
        designLinkURL(run.hyperlink) !== undefined ||
        textGradient(run) !== undefined ||
        nativeFontFeatures(run).length > 0,
    )
  );
}

export function composeText(node: NormalizedNode<"TEXT">): string {
  const runs = node.styledTextSegments ?? [];
  const paragraphs = nativeParagraphs(node);
  const ellipsis = textUsesEllipsis(node);
  if (
    !ellipsis &&
    paragraphs &&
    (paragraphs.length > 1 || paragraphs[0]?.marker)
  ) {
    const size = composeSize(node);
    const horizontal =
      node.textAlignHorizontal === "CENTER"
        ? "Alignment.CenterHorizontally"
        : node.textAlignHorizontal === "RIGHT"
          ? "AbsoluteAlignment.Right"
          : "AbsoluteAlignment.Left";
    const vertical =
      node.textAlignVertical === "BOTTOM"
        ? "Bottom"
        : node.textAlignVertical === "CENTER"
          ? "CenterVertically"
          : "Top";
    const content = paragraphs.map(
      ({ fragments, format, marker, depth, spacing }) => {
        const spans = fragments.map(({ index, text }) => ({
          run: runs[index],
          text,
        }));
        if (marker)
          spans.unshift({ run: { ...format, hyperlink: null }, text: marker });
        const rich = usesComposeRichText(spans.map(({ run }) => run));
        const literal = rich
          ? richText(spans)
          : kotlinString(spans[0]?.text ?? " ");
        const style = paragraphStyle(node, format, false, depth);
        if (!rich) style.push(...characterStyle(spans[0]?.run ?? format));
        if (spacing)
          style.push(`modifier = Modifier.padding(bottom = ${spacing}.dp)`);
        return `Text(\n${indentString([`text = ${literal}`, ...style].join(",\n"), 4)}\n)`;
      },
    );
    return composeLayout("Column", content.join("\n"), {
      ...(size.length && {
        modifier: composeModifier([
          ...size,
          `wrapContentHeight(Alignment.${vertical})`,
        ]),
      }),
      horizontalAlignment: horizontal,
    });
  }
  const inlineList = ellipsis && paragraphs && inlineListRuns(paragraphs);
  const rich = Boolean(inlineList) || usesComposeRichText(runs);
  const run = runs.length === 1 ? runs[0] : undefined;
  const literal = inlineList
    ? richText(
        inlineList.map(({ index, text, linked }) => ({
          run: linked ? runs[index] : { ...runs[index], hyperlink: null },
          text,
        })),
      )
    : rich
      ? richText(
          runs.map((run) => ({
            run,
            text: nativeTextCase(node.characters, run),
          })),
        )
      : kotlinString(
          run ? nativeTextCase(node.characters, run) : node.characters || "",
        );
  const args = [`text = ${literal}`, ...paragraphStyle(node, run)];
  if (!rich) args.push(...characterStyle(run ?? node));
  return `Text(\n${indentString(args.join(",\n"), 4)}\n)`;
}

function kotlinString(text: string) {
  // Kotlin regular strings accept JSON escapes except form feed, and interpolate '$'.
  return JSON.stringify(text)
    .replace(/\$/g, "\\$")
    .replace(/\\(\\|f)/g, (escape, char) =>
      char === "f" ? "\\u000c" : escape,
    );
}

function richText(runs: { run: NormalizedTextSegment; text: string }[]) {
  const spans = runs.map(({ run, text }) => {
    const append = `append(${kotlinString(text)})`;
    const style = characterStyle(run);
    const gradient = textGradient(run);
    if (gradient) style.push(`brush = ${composePaint(gradient)}`);
    const features = nativeFontFeatures(run);
    if (features.length)
      style.push(`fontFeatureSettings = ${kotlinString(features.join(", "))}`);
    const content = style.length
      ? `withStyle(SpanStyle(\n${indentString(style.join(",\n"), 4)}\n)) {\n    ${append}\n}`
      : append;
    const url = designLinkURL(run.hyperlink);
    return url
      ? `withLink(LinkAnnotation.Url(${kotlinString(url)})) {\n${indentString(content, 4)}\n}`
      : content;
  });
  return `buildAnnotatedString {\n${indentString(spans.join("\n"), 4)}\n}`;
}

function paragraphStyle(
  node: NormalizedNode<"TEXT">,
  run: NormalizedTextSegment | undefined,
  wholeLayer = true,
  depth = 0,
): string[] {
  const styles: string[] = [];

  const size = wholeLayer ? composeSize(node) : [];
  if (size.length) {
    const align =
      node.textAlignVertical === "CENTER"
        ? "CenterVertically"
        : node.textAlignVertical === "BOTTOM"
          ? "Bottom"
          : "";
    if (align) size.push(`wrapContentHeight(Alignment.${align})`);
    styles.push(`modifier = ${composeModifier(size)}`);
  }
  const limit = measuredNativeTextLineLimit(node);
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

  const runs = !wholeLayer && run ? [run] : (node.styledTextSegments ?? []);
  const indent = runs[0]?.paragraphIndent ?? 0;
  const nest = depth * (run?.fontSize ?? 0);
  const wrap = runs[0]?.textWrapStyle;
  const typography: string[] = [];
  const uniformIndent = runs.every(
    (segment) => (segment.paragraphIndent ?? 0) === indent,
  );
  if (nest || (uniformIndent && indent))
    typography.push(
      `textIndent = androidx.compose.ui.text.style.TextIndent(firstLine = ${numberToFixedString(nest + (uniformIndent ? indent : 0))}.sp${nest ? `, restLine = ${numberToFixedString(nest)}.sp` : ""})`,
    );
  if (
    (wrap === "BALANCE" || wrap === "PRETTY") &&
    runs.every((segment) => segment.textWrapStyle === wrap)
  ) {
    const preset = "androidx.compose.ui.text.style.LineBreak.Paragraph";
    typography.push(
      `lineBreak = ${
        wrap === "BALANCE"
          ? `${preset}.copy(strategy = androidx.compose.ui.text.style.LineBreak.Strategy.Balanced)`
          : preset
      }`,
    );
  }
  if (height && height > 0) {
    typography.push(
      "platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false)",
      "lineHeightStyle = androidx.compose.ui.text.style.LineHeightStyle(alignment = androidx.compose.ui.text.style.LineHeightStyle.Alignment.Center, trim = androidx.compose.ui.text.style.LineHeightStyle.Trim.None)",
    );
  }
  if (typography.length)
    styles.push(
      `style = androidx.compose.ui.text.TextStyle(${typography.join(", ")})`,
    );

  // Text align
  const alignment = TEXT_ALIGN_MAP[node.textAlignHorizontal];
  if (alignment) styles.push(`textAlign = TextAlign.${alignment}`);

  return styles;
}

function characterStyle(
  source: NormalizedTextSegment | NormalizedNode<"TEXT">,
) {
  const styles: string[] = [];
  const fontSize = source.fontSize;
  const weight = source.fontWeight;
  const fontName = source.fontName;
  let fontWeight = "";
  if (typeof fontSize === "number" && fontSize > 0)
    styles.push(`fontSize = ${numberToFixedString(fontSize)}.sp`);
  if (
    typeof weight === "number" &&
    Number.isInteger(weight) &&
    weight >= 1 &&
    weight <= 1000
  ) {
    const named = FONT_WEIGHT_MAP[weight];
    fontWeight = named ? "FontWeight." + named : `FontWeight(${weight})`;
    styles.push(`fontWeight = ${fontWeight}`);
  }
  const fontStyle =
    typeof fontName === "object" && /italic|oblique/i.test(fontName.style);
  if (fontStyle) styles.push("fontStyle = FontStyle.Italic");
  if (typeof fontName === "object" && fontName.family.trim()) {
    const generic = ANDROID_GENERIC_FONTS.get(
      fontName.family.trim().toLowerCase(),
    );
    const axes = fontVariations(fontName);
    const fontVariation = "androidx.compose.ui.text.font.FontVariation";
    const named = [
      `DeviceFontFamilyName(${kotlinString(fontName.family.trim())})`,
      fontWeight && `weight = ${fontWeight}`,
      fontStyle && "style = FontStyle.Italic",
      axes.length &&
        `variationSettings = ${fontVariation}.Settings(${axes.map(([axis, value]) => `${fontVariation}.Setting(${kotlinString(axis)}, ${value}f)`).join(", ")})`,
    ]
      .filter(Boolean)
      .join(", ");
    styles.push(
      `fontFamily = ${generic && !axes.length ? `FontFamily.${generic}` : `FontFamily(Font(${named}))`}`,
    );
  }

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
