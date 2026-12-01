import type { Paint } from "../api_types";
import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import { numberToFixedString } from "../common/numToAutoFixed";
import {
  commonLetterSpacing,
  textRunLineHeight,
} from "../common/commonTextHeightSpacing";
import { SwiftuiDefaultBuilder } from "./swiftuiDefaultBuilder";
import { swiftuiWeightMatcher } from "./builderImpl/swiftuiTextWeight";

import { SwiftUIElement } from "./builderImpl/swiftuiParser";
import { swiftString } from "../common/stringLiterals";
import { swiftuiSolidColorFromDirectFills } from "./builderImpl/swiftuiColor";

export class SwiftuiTextBuilder extends SwiftuiDefaultBuilder {
  usesLineHeight = false;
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
    if (style.toLowerCase().match("italic")) {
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
    const runs = (node.styledTextSegments ?? []).map((segment) =>
      this.textRun(segment),
    );
    this.element = new SwiftUIElement(
      runs.length > 1
        ? `Text("""\n${runs.map((run) => "\\(" + run + ")").join("")}\n""")`
        : (runs[0] ?? 'Text("")'),
    );
    const first = node.styledTextSegments?.[0];
    const target = first && textRunLineHeight(node, first);
    if (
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
    if (
      node.textAlignHorizontal === "CENTER" ||
      node.textAlignHorizontal === "RIGHT"
    )
      this.pushModifier([
        "multilineTextAlignment",
        node.textAlignHorizontal === "CENTER" ? ".center" : ".trailing",
      ]);
    if (node.textAutoResize !== "WIDTH_AND_HEIGHT") {
      const fill = node.parent && node.layoutSizingHorizontal === "FILL";
      if (fill)
        this.pushModifier([
          "frame",
          "maxWidth: .infinity" + this.textAlignment(node),
        ]);
      const dimensions = [
        fill ? "" : `width: ${numberToFixedString(node.width)}`,
      ];
      if (node.textAutoResize !== "HEIGHT")
        dimensions.push(`height: ${numberToFixedString(node.height)}`);
      const args = dimensions.filter(Boolean).join(", ");
      if (args) this.pushModifier(["frame", args + this.textAlignment(node)]);
    }
    return this.effects(node);
  }

  private textRun(segment: NormalizedTextSegment): string {
    const text =
      segment.textCase === "LOWER"
        ? segment.characters.toLowerCase()
        : segment.textCase === "UPPER"
          ? segment.characters.toUpperCase()
          : segment.characters;
    return new SwiftUIElement(`Text(${swiftString(text)})`)
      .addModifier([
        "font",
        `Font.custom(${swiftString(segment.fontName.family)}, size: ${numberToFixedString(segment.fontSize)})${this.fontWeight(segment.fontWeight)}`,
      ])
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
      return `, alignment: .${hAlign}`;
    } else if (!hAlign && vAlign) {
      // result should be top or bottom
      return `, alignment: .${vAlign}`;
    } else if (hAlign && vAlign) {
      // make the first char from hAlign uppercase
      const hAlignUpper = hAlign.charAt(0).toUpperCase() + hAlign.slice(1);
      // result should be topLeading, topTrailing, bottomLeading or bottomTrailing
      return `, alignment: .${vAlign}${hAlignUpper}`;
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
