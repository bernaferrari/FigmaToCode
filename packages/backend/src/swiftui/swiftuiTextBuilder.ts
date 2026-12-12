import type { Paint } from "../api_types";
import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import { numberToFixedString } from "../common/numToAutoFixed";
import {
  commonLetterSpacing,
  textRunLineHeight,
  measuredNativeTextLineLimit,
  textUsesEllipsis,
} from "../common/commonTextHeightSpacing";
import { SwiftuiDefaultBuilder } from "./swiftuiDefaultBuilder";
import { swiftuiWeightMatcher } from "./builderImpl/swiftuiTextWeight";

import { SwiftUIElement } from "./builderImpl/swiftuiParser";
import { swiftString } from "../common/stringLiterals";
import { nativeTextCase } from "../common/textCase";
import { designLinkURL } from "../common/textLinks";
import { fontVariations } from "../common/fontVariations";
import { inlineListRuns, nativeParagraphs } from "../common/nativeParagraphs";
import { swiftuiSolidColorFromDirectFills } from "./builderImpl/swiftuiColor";

export class SwiftuiTextBuilder extends SwiftuiDefaultBuilder {
  usesLineHeight = false;
  usesVariableFonts = false;
  textDecoration(textDecoration: TextDecoration): string | null {
    switch (textDecoration) {
      case "UNDERLINE":
        // https://developer.apple.com/documentation/swiftui/text/underline(_:color:)
        return "underline";
      case "STRIKETHROUGH":
        // https://developer.apple.com/documentation/swiftui/text/strikethrough(_:color:)
        return "strikethrough";
      case "NONE":
        return null;
    }
  }

  textColor(fills: Paint[]): string {
    const fillColor = swiftuiSolidColorFromDirectFills(fills);
    if (fillColor) {
      return fillColor;
    }
    return "";
  }

  textStyle(style: string): string | null {
    // https://developer.apple.com/documentation/swiftui/text/italic()
    if (/italic|oblique/i.test(style)) {
      return "italic";
    }
    return null;
  }

  fontWeight(fontWeight: number): string {
    // for some reason this must be set before the multilineTextAlignment
    if (fontWeight !== 400) {
      const weight = swiftuiWeightMatcher(fontWeight);
      return `.weight(${weight})`;
    }
    return "";
  }

  createText(node: NormalizedNode<"TEXT">): this {
    const segments = node.styledTextSegments ?? [];
    const combine = (runs: string[], empty: string) =>
      runs.length > 1
        ? `Text("""\n${runs.map((run) => "\\(" + run + ")").join("")}\n""")`
        : (runs[0] ?? `Text(verbatim: ${swiftString(empty)})`);
    const paragraphs = nativeParagraphs(node);
    const ellipsis = textUsesEllipsis(node);
    const inlineList = ellipsis && paragraphs && inlineListRuns(paragraphs);
    const alignment = {
      LEFT: ".leading",
      CENTER: ".center",
      RIGHT: ".trailing",
      JUSTIFIED: "",
    }[node.textAlignHorizontal];
    const boundedWidth =
      node.layoutSizingHorizontal === "FILL" ||
      (node.textAutoResize !== "WIDTH_AND_HEIGHT" &&
        node.layoutSizingHorizontal !== "HUG");
    const contents = !ellipsis
      ? paragraphs?.map(({ fragments, format, marker, depth, spacing }) => {
          const spans = fragments.map(({ index, text }) =>
            this.textRun(node.characters, node.styledTextSegments[index], text),
          );
          if (marker)
            spans.unshift(
              this.textRun(
                node.characters,
                { ...format, hyperlink: null },
                marker,
              ),
            );
          const view = combine(spans, " ");
          const indent =
            (format.paragraphIndent ?? 0) + depth * format.fontSize;
          const lineHeight = textRunLineHeight(node, format);
          if (lineHeight) this.usesLineHeight = true;
          return (
            view +
            (lineHeight
              ? `\n.modifier(FigmaLineHeight(points: ${numberToFixedString(lineHeight)}, extra: 0))`
              : "") +
            (indent > 0 ? `\n.padding(.leading, ${indent})` : "") +
            (boundedWidth
              ? `\n.frame(maxWidth: .infinity, alignment: ${alignment || ".leading"})`
              : "") +
            (spacing ? `\n.padding(.bottom, ${spacing})` : "")
          );
        })
      : undefined;
    this.element = new SwiftUIElement(
      contents
        ? `VStack(alignment: ${alignment || ".leading"}, spacing: 0) {\n${contents.join("\n")}\n}`
        : combine(
            inlineList
              ? inlineList.map(({ index, text, linked }) =>
                  this.textRun(
                    node.characters,
                    linked
                      ? segments[index]
                      : { ...segments[index], hyperlink: null },
                    text,
                  ),
                )
              : segments.map((segment) =>
                  this.textRun(node.characters, segment),
                ),
            node.characters || "",
          ),
    );
    const first = node.styledTextSegments?.[0];
    const target = first && textRunLineHeight(node, first);
    if (
      !contents &&
      target &&
      node.styledTextSegments?.every(
        (run) => textRunLineHeight(node, run) === target,
      )
    ) {
      const extra =
        node.lineHeightPercent && node.lineHeightPx
          ? Math.max(
              0,
              target - (node.lineHeightPx * 100) / node.lineHeightPercent,
            )
          : 0;
      this.usesLineHeight = true;
      this.pushModifier([
        "modifier",
        `FigmaLineHeight(points: ${numberToFixedString(target)}, extra: ${numberToFixedString(extra)})`,
      ]);
    }
    const limit = measuredNativeTextLineLimit(node);
    if (limit) this.pushModifier(["lineLimit", String(limit)]);
    if (textUsesEllipsis(node)) this.pushModifier(["truncationMode", ".tail"]);
    if (alignment) this.pushModifier(["multilineTextAlignment", alignment]);
    return this.size(node, this.textAlignment(node)).effects(node);
  }

  private textRun(
    characters: string,
    segment: NormalizedTextSegment,
    text = nativeTextCase(characters, segment),
  ): string {
    const url = designLinkURL(segment.hyperlink);
    const view = url
      ? `Text({ () -> AttributedString in\n  var caption = AttributedString(${swiftString(text)})\n  caption.link = URL(string: ${swiftString(url)})\n  return caption\n}())`
      : `Text(verbatim: ${swiftString(text)})`;
    const caps =
      segment.textCase === "SMALL_CAPS"
        ? ".smallCaps()"
        : segment.textCase === "SMALL_CAPS_FORCED"
          ? ".lowercaseSmallCaps()"
          : "";
    const axes = fontVariations(segment.fontName);
    const family = swiftString(segment.fontName.family);
    const size = numberToFixedString(segment.fontSize);
    const fallback = `Font.custom(${family}, size: ${size})${this.fontWeight(segment.fontWeight)}`;
    if (axes.length) this.usesVariableFonts = true;
    const font = axes.length
      ? `(figmaVariableFont(${family}, size: ${size}, axes: [${axes
          .map(([axis, value]) => {
            const id = [...axis].reduce(
              (value, character) => value * 256 + character.charCodeAt(0),
              0,
            );
            return `0x${id.toString(16)}: ${value}`;
          })
          .join(", ")}]).map { Font($0) } ?? ${fallback})`
      : fallback;
    return new SwiftUIElement(view)
      .addModifier(["font", font + caps])
      .addModifier([
        "tracking",
        this.letterSpacing(segment.letterSpacing, segment.fontSize),
      ])
      .addModifier([this.textDecoration(segment.textDecoration), ""])
      .addModifier([this.textStyle(segment.fontName.style), ""])
      .addModifier(["foregroundColor", this.textColor(segment.fills) || null])
      .toString();
  }

  letterSpacing = (
    letterSpacing: LetterSpacing,
    fontSize: number,
  ): string | null => {
    const value = commonLetterSpacing(letterSpacing, fontSize);
    if (value !== 0) {
      return numberToFixedString(value);
    }
    return null;
  };

  // SwiftUI has two alignments for Text, when it is a single line and when it is multiline. This one is for single line.
  textAlignment = (node: NormalizedNode<"TEXT">): string => {
    let hAlign = "";
    if (node.textAlignHorizontal === "LEFT") {
      hAlign = "leading";
    } else if (node.textAlignHorizontal === "RIGHT") {
      hAlign = "trailing";
    }

    let vAlign = "";
    if (node.textAlignVertical === "TOP") {
      vAlign = "top";
    } else if (node.textAlignVertical === "BOTTOM") {
      vAlign = "bottom";
    }

    if (hAlign && !vAlign) {
      // result should be leading or trailing
      return `alignment: .${hAlign}`;
    } else if (!hAlign && vAlign) {
      // result should be top or bottom
      return `alignment: .${vAlign}`;
    } else if (hAlign && vAlign) {
      // make the first char from hAlign uppercase
      const hAlignUpper = hAlign.charAt(0).toUpperCase() + hAlign.slice(1);
      // result should be topLeading, topTrailing, bottomLeading or bottomTrailing
      return `alignment: .${vAlign}${hAlignUpper}`;
    }

    // when they are centered
    return "";
  };
}

export const swiftLineHeightSource = `struct FigmaLineHeight: ViewModifier {
  let points: CGFloat, extra: CGFloat
  func body(content: Content) -> some View {
    #if compiler(>=6.2)
    if #available(iOS 26, macOS 26, watchOS 26, tvOS 26, visionOS 26, *) {
      content.lineHeight(.exact(points: points))
    } else {
      content.lineSpacing(extra)
    }
    #else
    content.lineSpacing(extra)
    #endif
  }
}`;
