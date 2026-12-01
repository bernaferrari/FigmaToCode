import type { NormalizedNode } from "../normalizedNode";
import {
  generateWidgetCode,
  skipDefaultProperty,
  numberToFixedString,
} from "./../common/numToAutoFixed";
import { dartString } from "../common/stringLiterals";
import { flutterSize } from "./builderImpl/flutterSize";
import { FlutterDefaultBuilder } from "./flutterDefaultBuilder";
import { flutterColorFromDirectFills } from "./builderImpl/flutterColor";
import {
  commonLetterSpacing,
  textRunLineHeight,
  textLineLimit,
} from "../common/commonTextHeightSpacing";

export class FlutterTextBuilder extends FlutterDefaultBuilder {
  node?: NormalizedNode<"TEXT">;

  constructor(optChild: string = "") {
    super(optChild);
  }

  reset(): void {
    this.child = "";
  }

  createText(node: NormalizedNode<"TEXT">): this {
    this.node = node;
    let alignHorizontal =
      node.textAlignHorizontal?.toString()?.toLowerCase() ?? "left";
    alignHorizontal =
      alignHorizontal === "justified" ? "justify" : alignHorizontal;

    const limit = textLineLimit(node);
    const basicTextStyle = {
      maxLines: limit ?? "",
      overflow: limit ? "TextOverflow.ellipsis" : "",
      textAlign:
        alignHorizontal !== "left" ? `TextAlign.${alignHorizontal}` : "",
    };

    const segments = this.getTextSegments(node);
    if (segments.length === 1) {
      this.child = generateWidgetCode(
        "Text",
        {
          ...basicTextStyle,
          style: segments[0].style,
        },
        [dartString(segments[0].text)],
      );
    } else {
      this.child = generateWidgetCode("Text.rich", basicTextStyle, [
        generateWidgetCode("TextSpan", {
          children: segments.map((segment) =>
            generateWidgetCode("TextSpan", {
              text: dartString(segment.text),
              style: segment.style,
            }),
          ),
        }),
      ]);
    }

    return this;
  }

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
      const color = flutterColorFromDirectFills(segment.fills);

      const fontSize = `${numberToFixedString(segment.fontSize)}`;
      const fontStyle = this.fontStyle(segment.fontName);
      const fontFamily = dartString(segment.fontName.family);
      const weight = Math.max(
        1,
        Math.min(1000, Math.round(segment.fontWeight)),
      );
      const fontWeight =
        weight <= 900 && weight % 100 === 0
          ? `FontWeight.w${weight}`
          : `FontWeight(${weight})`;
      const lineHeight = textRunLineHeight(node, segment);
      const letterSpacing = this.letterSpacing(
        segment.letterSpacing,
        segment.fontSize,
      );

      const styleProperties: { [key: string]: string } = {
        color: color,
        fontSize: fontSize,
        fontStyle: fontStyle,
        fontFamily: fontFamily,
        fontWeight: fontWeight,
        decoration: skipDefaultProperty(
          this.getFlutterTextDecoration(segment.textDecoration),
          "TextDecoration.none",
        ),
        // textTransform: textTransform,
        height:
          lineHeight && segment.fontSize
            ? String(Number((lineHeight / segment.fontSize).toFixed(5)))
            : "",
        letterSpacing: letterSpacing || "0",
      };

      if (
        (segment.openTypeFeatures as unknown as { SUBS: boolean }).SUBS === true
      ) {
        styleProperties.fontFeatures = `[FontFeature.enable("subs")]`;
      } else if (
        (segment.openTypeFeatures as unknown as { SUPS: boolean }).SUPS === true
      ) {
        styleProperties.fontFeatures = `[FontFeature.enable("sups")]`;
      }

      // Add text-shadow if a drop shadow is applied
      const shadow = this.textShadow();
      if (shadow) {
        styleProperties.shadows = shadow;
      }

      const style = generateWidgetCode("TextStyle", styleProperties);

      let text = segment.characters;
      if (segment.textCase === "LOWER") {
        text = text.toLowerCase();
      } else if (segment.textCase === "UPPER") {
        text = text.toUpperCase();
      }

      return {
        style: style,
        text,
        openTypeFeatures: segment.openTypeFeatures,
      };
    });
  }

  getFlutterTextDecoration(decoration: TextDecoration): string {
    switch (decoration) {
      case "UNDERLINE":
        return "TextDecoration.underline";
      case "STRIKETHROUGH":
        return "TextDecoration.lineThrough";
      default:
        return "TextDecoration.none";
    }
  }

  letterSpacing(letterSpacing: LetterSpacing, fontSize: number): string {
    const value = commonLetterSpacing(letterSpacing, fontSize);
    if (value) {
      return numberToFixedString(value);
    }
    return "";
  }

  textAutoSize(node: NormalizedNode<"TEXT">): this {
    let result = this.child;

    const { width, height, constraints } = flutterSize(node);

    if (
      (height || node.layoutSizingVertical === "FILL") &&
      (node.textAlignVertical === "CENTER" ||
        node.textAlignVertical === "BOTTOM")
    ) {
      const vertical =
        node.textAlignVertical === "BOTTOM" ? "bottom" : "center";
      const horizontal =
        { RIGHT: "Right", CENTER: "Center", LEFT: "Left", JUSTIFIED: "Left" }[
          node.textAlignHorizontal
        ] ?? "Left";
      const alignment =
        vertical === "center" && horizontal === "Center"
          ? "center"
          : vertical + horizontal;
      result = generateWidgetCode("Align", {
        alignment: `Alignment.${alignment}`,
        widthFactor: 1,
        heightFactor: 1,
        child: result,
      });
    }
    if (width || height) {
      result = generateWidgetCode("SizedBox", { width, height, child: result });
    }
    if (Object.keys(constraints).length) {
      result = generateWidgetCode("ConstrainedBox", {
        constraints: generateWidgetCode("BoxConstraints", constraints),
        child: result,
      });
    }

    this.child = result;
    return this;
  }

  fontStyle = (fontName: FontName): string => {
    const lowercaseStyle = fontName.style.toLowerCase();
    if (lowercaseStyle.match("italic")) {
      return "FontStyle.italic";
    }
    return "";
  };

  /**
   * New method to handle text shadow.
   * Checks if a drop shadow effect is applied to the node and
   * returns Flutter code for the TextStyle "shadows" property.
   */
  textShadow(): string {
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
        const hex = ((1 << 24) + (r << 16) + (g << 8) + b)
          .toString(16)
          .slice(1)
          .toUpperCase();
        return `[Shadow(offset: Offset(${offsetX}, ${offsetY}), blurRadius: ${blurRadius}, color: Color(0xFF${hex}).withOpacity(${ds.color.a.toFixed(
          2,
        )}))]`;
      }
    }
    return "";
  }
}
