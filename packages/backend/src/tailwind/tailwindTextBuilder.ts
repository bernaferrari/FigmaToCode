import { numberToFixedString } from "../common/numToAutoFixed";
import type { Paint } from "../api_types";
import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import {
  textNeedsPreservedSpaces,
  webSmallCaps,
  webTextAlignment,
  webTextContent,
  webTextShadow,
} from "../common/webText";
import { encode } from "html-entities";
import { cssFontVariations } from "../common/fontVariations";
import {
  commonLetterSpacing,
  textRunLineHeight,
} from "../common/commonTextHeightSpacing";
import { escapeJSXText } from "../common/parseJSX";
import {
  tailwindColorFromFills,
  tailwindGradientFromFills,
} from "./builderImpl/tailwindColor";
import {
  pxToFontSize,
  pxToLetterSpacing,
  pxToLineHeight,
} from "./conversionTables";
import { TailwindDefaultBuilder } from "./tailwindDefaultBuilder";
import { config } from "./tailwindConfig";

export class TailwindTextBuilder extends TailwindDefaultBuilder<
  NormalizedNode<"TEXT">
> {
  getTextSegments(node: NormalizedNode<"TEXT">): {
    style: string;
    text: string;
    lines: string[];
    openTypeFeatures: { [key: string]: boolean };
  }[] {
    const segments = node.styledTextSegments;

    if (!segments) {
      return [];
    }

    return segments.map((segment) => {
      const color = this.getTailwindColorFromFills(segment.fills);
      const textDecoration = this.textDecoration(segment.textDecoration);
      const textTransform = this.textTransform(segment.textCase);
      const variations = cssFontVariations(segment.fontName, "'");
      const caps = webSmallCaps(segment.textCase);
      const lineHeightStyle = this.lineHeight(segment);
      const letterSpacingStyle = this.letterSpacing(
        segment.letterSpacing,
        segment.fontSize,
      );
      const shadows = webTextShadow(node);
      const shadowStyle = shadows
        ? `[text-shadow:${shadows.replaceAll(" ", "_")}]`
        : "";

      const styleClasses = [
        color,
        this.fontSize(segment.fontSize),
        this.fontWeight(segment.fontWeight),
        /italic|oblique/i.test(segment.fontName.style) ? "italic" : "",
        this.fontFamily(segment.fontName),
        textDecoration,
        textTransform,
        caps ? `[font-variant-caps:${caps}]` : "",
        variations
          ? `[font-variation-settings:${variations.replaceAll(" ", "_")}]`
          : "",
        lineHeightStyle,
        letterSpacingStyle,
        shadowStyle,
      ]
        .filter(Boolean)
        .join(" ");

      const content = webTextContent(node, segment);
      const lines = content
        .split(/\r?\n/)
        .map((line) =>
          this.needsJSXTextEscaping ? escapeJSXText(line) : encode(line),
        );
      return {
        style: styleClasses,
        text: lines.join("<br/>"),
        lines,
        openTypeFeatures: segment.openTypeFeatures,
      };
    });
  }

  getTailwindColorFromFills = (fills: ReadonlyArray<Paint>) => {
    const gradient = tailwindGradientFromFills(this.settings, fills, this.node);
    if (gradient) return gradient + " bg-clip-text text-transparent";
    if (!fills.length) return "text-transparent";
    return tailwindColorFromFills(this.settings, fills, "text");
  };

  fontSize = (fontSize: number) => {
    return `text-${pxToFontSize(this.settings, fontSize)}`;
  };

  fontWeight = (fontWeight: number): string => {
    const weight = config.fontWeight[fontWeight];
    return weight ? `font-${weight}` : `font-[number:${fontWeight}]`;
  };

  indentStyle = (indentation: number) => {
    // Convert indentation to the appropriate Tailwind CSS class.
    // This can be based on your project's configuration and spacing scale.
    // For example, suppose your project uses the default Tailwind CSS spacing scale:
    return `pl-${Math.round(indentation)}`;
  };

  fontFamily = (fontName: FontName): string => {
    // Check if the font matches the base font family setting
    const baseFontFamily = this.settings.baseFontFamily;

    // If the font matches exactly the base font, don't add a class
    if (
      baseFontFamily &&
      fontName.family.toLowerCase() === baseFontFamily.toLowerCase()
    ) {
      return "";
    }

    const fontFamilyCustomConfig = this.settings.fontFamilyCustomConfig;

    if (fontFamilyCustomConfig) {
      // Check if current font is part of custom tailwind config
      for (const family in fontFamilyCustomConfig) {
        if (fontFamilyCustomConfig[family].includes(fontName.family)) {
          return `font-${family}`;
        }
      }
    } else {
      // Check if the font is in one of the Tailwind default font stacks
      if (config.fontFamily.sans.includes(fontName.family)) {
        return "font-sans";
      }
      if (config.fontFamily.serif.includes(fontName.family)) {
        return "font-serif";
      }
      if (config.fontFamily.mono.includes(fontName.family)) {
        return "font-mono";
      }
    }

    const underscoreFontName = fontName.family.replace(/\s/g, "_");

    return "font-['" + underscoreFontName + "']";
  };

  /**
   * https://tailwindcss.com/docs/letter-spacing/
   * example: tracking-widest
   */
  letterSpacing(letterSpacing: LetterSpacing, fontSize: number): string {
    const letterSpacingProp = commonLetterSpacing(letterSpacing, fontSize);
    if (letterSpacingProp < 0)
      return `tracking-[${numberToFixedString(letterSpacingProp)}px]`;
    if (letterSpacingProp > 0) {
      const value = pxToLetterSpacing(
        this.settings,
        letterSpacingProp,
        fontSize,
      );
      return `tracking-${value}`;
    }

    return "";
  }

  /**
   * https://tailwindcss.com/docs/line-height/
   * example: leading-3
   */
  lineHeight(segment: NormalizedTextSegment): string {
    const height = textRunLineHeight(this.node, segment);
    return height && height > 0
      ? `leading-${pxToLineHeight(this.settings, height)}`
      : "leading-[normal]";
  }

  paragraphFont(segment: NormalizedTextSegment): void {
    this.addAttributes(
      this.fontFamily(segment.fontName),
      this.fontSize(segment.fontSize),
      this.lineHeight(segment),
    );
  }

  /**
   * https://tailwindcss.com/docs/text-align/
   * example: text-justify
   */
  textAlignHorizontal(): this {
    const alignment = webTextAlignment(this.node.textAlignHorizontal);
    if (alignment) this.addAttributes(`text-${alignment}`);
    return this;
  }

  /**
   * https://tailwindcss.com/docs/vertical-align/
   * example: align-top, align-middle, align-bottom
   */
  textLayout(): this {
    this.blur();
    const node = this.node;
    if (
      node.textAutoResize !== "WIDTH_AND_HEIGHT" ||
      node.layoutSizingHorizontal === "FILL"
    )
      this.addAttributes(
        this.settings.useTailwind4 ? "wrap-break-word" : "break-words",
      );
    switch (node.textAlignVertical) {
      case "CENTER":
        this.addAttributes("content-center");
        break;
      case "BOTTOM":
        this.addAttributes("content-end");
        break;
      default:
        break;
    }

    if (textNeedsPreservedSpaces(node.characters))
      this.addAttributes("whitespace-pre-wrap");
    return this;
  }

  /**
   * https://tailwindcss.com/docs/text-transform/
   * example: uppercase
   */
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

  /**
   * https://tailwindcss.com/docs/text-decoration/
   * example: underline
   */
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

  reset(): void {
    this.attributes = [];
  }
}
