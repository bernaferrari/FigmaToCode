import type { NormalizedNode } from "../normalizedNode";
import { commonLetterSpacing } from "../common/commonTextHeightSpacing";
import { numberToFixedString } from "../common/numToAutoFixed";
import { ComposeDefaultBuilder } from "./composeDefaultBuilder";
import { rgbTo6hex } from "../common/color";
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

export class ComposeTextBuilder extends ComposeDefaultBuilder {
  constructor() {
    super("");
  }

  createText(node: NormalizedNode<"TEXT">): this {
    this.child = this.getText(node);
    return this;
  }

  private getText(node: NormalizedNode<"TEXT">): string {
    const text = node.characters || "";
    const textStyles = this.getTextStyles(node);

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

  private getTextStyles(node: NormalizedNode<"TEXT">): string {
    const styles: string[] = [];

    // Font size
    if (typeof node.fontSize === "number" && node.fontSize > 0) {
      styles.push(`fontSize = ${numberToFixedString(node.fontSize)}.sp`);
    }

    // Font weight
    if (typeof node.fontWeight === "number") {
      const weight = this.mapFontWeight(node.fontWeight);
      if (weight) {
        styles.push(`fontWeight = FontWeight.${weight}`);
      }
    }

    // Text color
    const fill = retrieveTopFill(node.fills);
    if (fill?.type === "SOLID") {
      const color = rgbTo6hex(fill.color);
      styles.push(`color = Color(0xFF${color.toUpperCase()})`);
    }

    // Letter spacing
    if (
      typeof node.letterSpacing === "object" &&
      node.letterSpacing &&
      node.letterSpacing.value !== 0
    ) {
      const spacing = commonLetterSpacing(
        node.letterSpacing,
        node.fontSize as number,
      );
      styles.push(`letterSpacing = ${spacing}.sp`);
    }

    // Line height
    if (
      typeof node.lineHeight === "object" &&
      node.lineHeight.unit === "PIXELS"
    ) {
      styles.push(`lineHeight = ${node.lineHeight.value}.sp`);
    }

    // Text align
    if (node.textAlignHorizontal !== "LEFT") {
      const alignment = this.mapTextAlign(node.textAlignHorizontal);
      if (alignment) {
        styles.push(`textAlign = TextAlign.${alignment}`);
      }
    }

    // Text decoration
    if (node.textDecoration === "UNDERLINE") {
      styles.push(`textDecoration = TextDecoration.Underline`);
    } else if (node.textDecoration === "STRIKETHROUGH") {
      styles.push(`textDecoration = TextDecoration.LineThrough`);
    }

    return styles.join(",\n    ");
  }

  private mapFontWeight(weight: number): string | null {
    return FONT_WEIGHT_MAP[weight] || null;
  }

  private mapTextAlign(align: string): string | null {
    return TEXT_ALIGN_MAP[align] || null;
  }

  textAutoSize(node: NormalizedNode<"TEXT">): this {
    // Compose doesn't have equivalent to Flutter's textAutoSize
    // Instead, we can use maxLines and overflow properties
    if (node.textAutoResize === "NONE") {
      // Fixed size text
      this.child = this.child.replace(
        /Text\(/,
        `Text(
    maxLines = 1,
    overflow = TextOverflow.Ellipsis,`,
      );
    }
    return this;
  }
}
