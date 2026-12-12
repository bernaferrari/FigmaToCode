import { numberToFixedString } from "../common/numToAutoFixed";
import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import {
  textNeedsPreservedSpaces,
  webSmallCaps,
  webTextAlignment,
  webTextContent,
  webTextShadow,
  webTextTag,
} from "../common/webText";
import { encode } from "html-entities";
import { cssFontVariations } from "../common/fontVariations";
import {
  formatMultipleJSXArray,
  formatWithJSX,
  escapeJSXText,
} from "../common/parseJSX";
import { HtmlDefaultBuilder } from "./htmlDefaultBuilder";
import { retrieveTopFill } from "../common/retrieveFill";
import {
  htmlColorFromFills,
  htmlGradientFromFills,
} from "./builderImpl/htmlColor";
import {
  commonLetterSpacing,
  textRunLineHeight,
} from "../common/commonTextHeightSpacing";
import { generateUniqueClassName, getComponentName } from "./htmlStyles";

export class HtmlTextBuilder extends HtmlDefaultBuilder<
  NormalizedNode<"TEXT">
> {
  getTextSegments(node: NormalizedNode<"TEXT">): {
    styles: string[];
    text: string;
    lines: string[];
    tag: string;
    className?: string;
    componentName?: string;
  }[] {
    const segments = node.styledTextSegments;
    if (!segments) {
      return [];
    }

    return segments.map((segment, index) => {
      // Prepare additional CSS properties from layer blur and drop shadow effects.
      const additionalStyles: { [key: string]: string } = {};

      const textShadowStyle = webTextShadow(this.node);
      if (textShadowStyle) {
        additionalStyles["text-shadow"] = textShadowStyle;
      }

      const fill = retrieveTopFill(segment.fills);
      const gradient = fill && htmlGradientFromFills(fill, node);
      const styles = formatMultipleJSXArray(
        {
          color:
            !fill || gradient
              ? "transparent"
              : htmlColorFromFills(segment.fills),
          ...(gradient && { background: gradient, "background-clip": "text" }),
          "font-size": segment.fontSize,
          "font-family": cssFontFamily(segment.fontName.family),
          "font-style": this.getFontStyle(segment.fontName.style),
          "font-weight": `${segment.fontWeight}`,
          "text-decoration": this.textDecoration(segment.textDecoration),
          "text-transform": this.textTransform(segment.textCase),
          "font-variant-caps": webSmallCaps(segment.textCase),
          "font-variation-settings": cssFontVariations(segment.fontName),
          "line-height": this.lineHeight(segment),
          "letter-spacing": this.letterSpacing(
            segment.letterSpacing,
            segment.fontSize,
          ),
          "word-wrap": "break-word",
          ...additionalStyles,
        },
        this.isJSX,
      );

      const content = webTextContent(node, segment);
      const lines = content
        .split(/\r?\n/)
        .map(
          this.settings.htmlGenerationMode === "svelte" &&
            textNeedsPreservedSpaces(content)
            ? (line) => (line ? `{${JSON.stringify(line)}}` : "")
            : (line) =>
                this.needsJSXTextEscaping ? escapeJSXText(line) : encode(line),
        );
      const tag = webTextTag(segment.openTypeFeatures);
      const result = { styles, text: lines.join("<br/>"), lines, tag };

      // Add class name and component name for Svelte or styled-components modes
      const mode = this.settings.htmlGenerationMode;
      if (
        (mode === "svelte" || mode === "styled-components") &&
        styles.length
      ) {
        // Use the pre-assigned uniqueId from the segment if available,
        // or generate one if not (as a fallback)
        const segmentName =
          segment.uniqueId ||
          `${(node.uniqueName || node.name || "text").replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase()}_text_${(index + 1).toString().padStart(2, "0")}`;

        const className = generateUniqueClassName(
          this.settings.classNameCounters,
          segmentName,
        );

        const componentName = getComponentName(
          this.settings.componentNameCounters,
          segmentName,
          className,
          tag,
        );

        // Store in cssCollection with consistent metadata
        this.settings.cssCollection[className] = {
          styles,
          nodeType: "TEXT",
          element: tag,
          componentName: componentName,
        };

        return mode === "styled-components"
          ? { ...result, componentName }
          : { ...result, className };
      }

      return result;
    });
  }

  fontSize(node: NormalizedNode<"TEXT">, isUI = false): this {
    if (typeof node.fontSize === "number") {
      const value = isUI ? Math.min(node.fontSize, 24) : node.fontSize;
      this.addStyles(formatWithJSX("font-size", this.isJSX, value));
    }
    return this;
  }

  textTrim(): this {
    if ("leadingTrim" in this.node && this.node.leadingTrim === "CAP_HEIGHT") {
      this.addStyles(formatWithJSX("text-box-trim", this.isJSX, "trim-both"));
      this.addStyles(
        formatWithJSX("text-box-edge", this.isJSX, "cap alphabetic"),
      );
    }
    return this;
  }

  textDecoration(textDecoration: TextDecoration): string {
    switch (textDecoration) {
      case "STRIKETHROUGH":
        return "line-through";
      case "UNDERLINE":
        return "underline";
      case "NONE":
        return "";
    }
  }

  textTransform(textCase: TextCase): string {
    switch (textCase) {
      case "UPPER":
        return "uppercase";
      case "LOWER":
        return "lowercase";
      case "ORIGINAL":
      case "SMALL_CAPS":
      case "SMALL_CAPS_FORCED":
      default:
        return "";
    }
  }

  letterSpacing(letterSpacing: LetterSpacing, fontSize: number): number | null {
    const letterSpacingProp = commonLetterSpacing(letterSpacing, fontSize);
    if (letterSpacingProp !== 0) {
      return letterSpacingProp;
    }
    return null;
  }

  lineHeight(segment: NormalizedTextSegment): string {
    const height = textRunLineHeight(this.node, segment);
    return height && height > 0 ? `${numberToFixedString(height)}px` : "normal";
  }

  paragraphFont(segment: NormalizedTextSegment): void {
    this.addStyles(
      formatWithJSX(
        "font-family",
        this.isJSX,
        cssFontFamily(segment.fontName.family),
      ),
      formatWithJSX("font-size", this.isJSX, segment.fontSize),
      formatWithJSX("line-height", this.isJSX, this.lineHeight(segment)),
    );
  }

  /**
   * https://tailwindcss.com/docs/font-style/
   * example: font-extrabold
   * example: italic
   */
  getFontStyle(style: string): string {
    if (/italic|oblique/i.test(style)) {
      return "italic";
    }
    return "";
  }

  textAlignHorizontal(): this {
    const alignment = webTextAlignment(this.node.textAlignHorizontal);
    if (alignment)
      this.addStyles(formatWithJSX("text-align", this.isJSX, alignment));
    return this;
  }

  textLayout(): this {
    this.blur();
    if (
      this.node.textAlignVertical === "CENTER" ||
      this.node.textAlignVertical === "BOTTOM"
    ) {
      this.addStyles(
        formatWithJSX(
          "align-content",
          this.isJSX,
          this.node.textAlignVertical === "CENTER" ? "center" : "end",
        ),
      );
    }
    if (textNeedsPreservedSpaces(this.node.characters)) {
      this.addStyles(formatWithJSX("white-space", this.isJSX, "pre-wrap"));
    }
    return this;
  }
}

// A Figma font family is one name, even if it contains CSS separators.
function cssFontFamily(family: string): string {
  const escaped = Array.from(family, (char) => {
    if (char === '"' || char === "\\") return "\\" + char;
    const code = char.charCodeAt(0);
    if (code < 32 || code === 127 || char === "<")
      return `\\${code.toString(16)} `;
    return char;
  }).join("");
  return `"${escaped}"`;
}
