import { numberToFixedString } from "../common/numToAutoFixed";
import type { Paint } from "../api_types";
import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";
import { textNeedsPreservedSpaces } from "../common/webText";
import { encode } from "html-entities";
import {
  commonLetterSpacing,
  textRunLineHeight,
} from "../common/commonTextHeightSpacing";
import { escapeJSXText } from "../common/parseJSX";
import { tailwindColorFromFills } from "./builderImpl/tailwindColor";
import {
  pxToFontSize,
  pxToLetterSpacing,
  pxToLineHeight,
  pxToBlur,
} from "./conversionTables";
import { TailwindDefaultBuilder } from "./tailwindDefaultBuilder";
import { config } from "./tailwindConfig";

export class TailwindTextBuilder extends TailwindDefaultBuilder<
  NormalizedNode<"TEXT">
> {
  getTextSegments(node: NormalizedNode<"TEXT">): {
    style: string;
    text: string;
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
      const lineHeightStyle = this.lineHeight(segment);
      const letterSpacingStyle = this.letterSpacing(
        segment.letterSpacing,
        segment.fontSize,
      );
      // const textIndentStyle = this.indentStyle(segment.indentation);
      const blurStyle = this.layerBlur();
      const shadowStyle = this.textShadow();

      const styleClasses = [
        color,
        this.fontSize(segment.fontSize),
        this.fontWeight(segment.fontWeight),
        /italic|oblique/i.test(segment.fontName.style) ? "italic" : "",
        this.fontFamily(segment.fontName),
        textDecoration,
        textTransform,
        lineHeightStyle,
        letterSpacingStyle,
        // textIndentStyle,
        blurStyle,
        shadowStyle,
      ]
        .filter(Boolean)
        .join(" ");

      const chars = this.needsJSXTextEscaping
        ? escapeJSXText(segment.characters)
        : encode(segment.characters);
      const charsWithLineBreak = chars.split("\n").join("<br/>");
      return {
        style: styleClasses,
        text: charsWithLineBreak,
        openTypeFeatures: segment.openTypeFeatures,
      };
    });
  }

  getTailwindColorFromFills = (fills: ReadonlyArray<Paint>) => {
    // Implement a function to convert fills to the appropriate Tailwind CSS color classes.
    // This can be based on your project's configuration and color palette.
    // For example, suppose your project uses the default Tailwind CSS color palette:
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
    // if alignHorizontal is LEFT, don't do anything because that is native
    const node = this.node;
    // only undefined in testing
    if (node.textAlignHorizontal && node.textAlignHorizontal !== "LEFT") {
      // todo when node.textAutoResize === "WIDTH_AND_HEIGHT" and there is no \n in the text, this can be ignored.
      switch (node.textAlignHorizontal) {
        case "CENTER":
          this.addAttributes(`text-center`);
          break;
        case "RIGHT":
          this.addAttributes(`text-right`);
          break;
        case "JUSTIFIED":
          this.addAttributes(`text-justify`);
          break;
        default:
          break;
      }
    }

    return this;
  }

  /**
   * https://tailwindcss.com/docs/vertical-align/
   * example: align-top, align-middle, align-bottom
   */
  textLayout(): this {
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
      case "TITLE":
        return "capitalize";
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

  /**
   * https://v3.tailwindcss.com/docs/blur
   */
  layerBlur = (): string => {
    if (this.node && this.node.effects) {
      const effects = this.node.effects;
      const blurEffect = effects.find(
        (effect) => effect.type === "LAYER_BLUR" && effect.visible !== false,
      );
      if (
        blurEffect &&
        "radius" in blurEffect &&
        blurEffect.radius &&
        blurEffect.radius > 0
      ) {
        const blurSuffix = pxToBlur(this.settings, blurEffect.radius);
        if (blurSuffix) {
          return `blur-${blurSuffix}`;
        }
      }
    }
    return "";
  };

  /**
   * New method to handle text shadow.
   * When a drop shadow is applied to a text element,
   * this method returns an arbitrary Tailwind utility class
   * in the following format:
   *
   * [text-shadow:_0px_4px_4px_rgb(0_0_0_/_0.50)]
   */
  textShadow = (): string => {
    if (this.node && this.node.effects) {
      const effects = this.node.effects;
      const dropShadow = effects.find(
        (effect) => effect.type === "DROP_SHADOW" && effect.visible !== false,
      );
      if (dropShadow) {
        const ds = dropShadow as DropShadowEffect;
        const offsetX = Math.round(ds.offset.x);
        const offsetY = Math.round(ds.offset.y);
        const blurRadius = Math.round(ds.radius);
        const r = Math.round(ds.color.r * 255);
        const g = Math.round(ds.color.g * 255);
        const b = Math.round(ds.color.b * 255);
        const aFixed = ds.color.a.toFixed(2);
        return `[text-shadow:_${offsetX}px_${offsetY}px_${blurRadius}px_rgb(${r}_${g}_${b}_/_${aFixed})]`;
      }
    }
    return "";
  };

  reset(): void {
    this.attributes = [];
  }
}
