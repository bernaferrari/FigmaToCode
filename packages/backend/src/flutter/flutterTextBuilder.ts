import type { NormalizedNode } from "../normalizedNode";
import {
  generateWidgetCode,
  skipDefaultProperty,
  numberToFixedString,
} from "./../common/numToAutoFixed";
import { dartString } from "../common/stringLiterals";
import { fontVariations } from "../common/fontVariations";
import { nativeParagraphs } from "../common/nativeParagraphs";
import { nativeFontFeatures, nativeTextCase } from "../common/textCase";
import { designLinkURL } from "../common/textLinks";
import { flutterSize } from "./builderImpl/flutterSize";
import { flutterShadow } from "./builderImpl/flutterShadow";
import { FlutterDefaultBuilder } from "./flutterDefaultBuilder";
import { flutterColorFromDirectFills } from "./builderImpl/flutterColor";
import {
  commonLetterSpacing,
  textRunLineHeight,
  exportedTextLineLimit,
  textUsesEllipsis,
} from "../common/commonTextHeightSpacing";

export class FlutterTextBuilder extends FlutterDefaultBuilder {
  usesLinks = false;
  constructor(optChild: string = "") {
    super(optChild);
  }

  reset(): void {
    this.child = "";
  }

  createText(node: NormalizedNode<"TEXT">): this {
    let alignHorizontal =
      node.textAlignHorizontal?.toString()?.toLowerCase() ?? "left";
    alignHorizontal =
      alignHorizontal === "justified" ? "justify" : alignHorizontal;

    const limit = exportedTextLineLimit(node);
    const basicTextStyle = {
      maxLines: limit ?? "",
      overflow: textUsesEllipsis(node) ? "TextOverflow.ellipsis" : "",
      textAlign: `TextAlign.${alignHorizontal}`,
      textHeightBehavior: node.styledTextSegments?.some((run) =>
        textRunLineHeight(node, run),
      )
        ? "const TextHeightBehavior(leadingDistribution: TextLeadingDistribution.even)"
        : "",
    };

    const segments = this.getTextSegments(node);
    const links = [
      ...new Set(segments.flatMap(({ url }) => (url ? [url] : []))),
    ];
    this.usesLinks = links.length > 0;
    const span = (
      segment: (typeof segments)[number],
      text = segment.text,
      linked = true,
    ) =>
      generateWidgetCode("TextSpan", {
        text: dartString(text),
        style: segment.style,
        recognizer:
          linked && segment.url ? `recognizer(${dartString(segment.url)})` : "",
      });
    const rich = (children: string[]) =>
      generateWidgetCode("Text.rich", basicTextStyle, [
        generateWidgetCode("TextSpan", { children }),
      ]);
    const paragraphs = nativeParagraphs(node);
    const ellipsis = textUsesEllipsis(node);
    const paragraphSpans = (
      {
        format,
        formatIndex,
        fragments,
        marker,
      }: NonNullable<typeof paragraphs>[number],
      keepEmptyLine: boolean,
    ) => {
      const indent = format.paragraphIndent ?? 0;
      const segment = segments[formatIndex];
      return [
        ...(indent > 0
          ? [`const WidgetSpan(child: SizedBox(width: ${indent}))`]
          : []),
        ...(marker ? [span(segment, marker, false)] : []),
        ...fragments.map(({ text, index }) => span(segments[index], text)),
        ...(keepEmptyLine && !fragments.length && !marker
          ? [span(segment, " ", false)]
          : []),
      ];
    };
    if (paragraphs && ellipsis) {
      this.child = rich(
        paragraphs.flatMap((paragraph, index) => [
          ...(index
            ? [span(segments[paragraph.formatIndex], "\n", false)]
            : []),
          ...paragraphSpans(paragraph, false),
        ]),
      );
    } else if (paragraphs) {
      this.child = generateWidgetCode("Column", {
        mainAxisSize: "MainAxisSize.min",
        // Figma's LEFT and RIGHT are physical alignments.
        textDirection: "TextDirection.ltr",
        crossAxisAlignment: `CrossAxisAlignment.${alignHorizontal === "center" ? "center" : alignHorizontal === "right" ? "end" : "start"}`,
        children: paragraphs.map((paragraph) => {
          const { format, depth, spacing } = paragraph;
          const content = rich(paragraphSpans(paragraph, true));
          return depth || spacing
            ? generateWidgetCode("Padding", {
                padding: `EdgeInsetsDirectional.only(start: ${depth * format.fontSize}, bottom: ${spacing})`,
                child: content,
              })
            : content;
        }),
      });
    } else if (segments.length <= 1 && !this.usesLinks) {
      this.child = generateWidgetCode(
        "Text",
        {
          ...basicTextStyle,
          style: segments[0]?.style ?? "",
        },
        [dartString(segments[0]?.text ?? node.characters ?? "")],
      );
    } else {
      this.child = rich(segments.map((segment) => span(segment)));
    }
    if (this.usesLinks) {
      this.child = generateWidgetCode("FigmaLinkedText", {
        urls: `const [${links.map(dartString).join(", ")}]`,
        builder: `(recognizer) => ${this.child}`,
      });
    }

    return this;
  }

  getTextSegments(node: NormalizedNode<"TEXT">): {
    style: string;
    text: string;
    openTypeFeatures: { [key: string]: boolean };
    url?: string;
  }[] {
    const segments = node.styledTextSegments;
    if (!segments) {
      return [];
    }

    const shadows = flutterShadow(node, "text");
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
        shadows,
      };

      const features = nativeFontFeatures(segment);
      if (features.length)
        styleProperties.fontFeatures = `[${features.map((feature) => `FontFeature.enable("${feature}")`).join(", ")}]`;
      const variations = fontVariations(segment.fontName);
      if (variations.length)
        styleProperties.fontVariations = `[${variations.map(([axis, value]) => `FontVariation(${dartString(axis)}, ${value})`).join(", ")}]`;

      const style = generateWidgetCode("TextStyle", styleProperties);

      const text = nativeTextCase(node.characters, segment);

      return {
        style: style,
        text,
        openTypeFeatures: segment.openTypeFeatures,
        url: designLinkURL(segment.hyperlink),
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
    if (/italic|oblique/i.test(fontName.style)) {
      return "FontStyle.italic";
    }
    return "";
  };
}
