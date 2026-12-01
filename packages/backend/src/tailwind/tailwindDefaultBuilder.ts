import { webGridStyles } from "../common/webGrid";
import { prefixUtilities } from "types/src/tailwindPrefix";
import type { NormalizedNode } from "../normalizedNode";
import {
  stringToClassName,
  numberToFixedString,
} from "./../common/numToAutoFixed";
import { tailwindShadow } from "./builderImpl/tailwindShadow";
import {
  tailwindVisibility,
  tailwindRotation,
  tailwindOpacity,
  tailwindBlendMode,
  tailwindBackgroundBlendMode,
} from "./builderImpl/tailwindBlend";
import {
  tailwindBorderWidth,
  tailwindBorderRadius,
} from "./builderImpl/tailwindBorder";
import {
  tailwindColorFromFills,
  tailwindGradientFromFills,
} from "./builderImpl/tailwindColor";
import { tailwindSizePartial } from "./builderImpl/tailwindSize";
import { tailwindPadding } from "./builderImpl/tailwindPadding";
import {
  commonIsAbsolutePosition,
  getCommonPositionValue,
} from "../common/commonPosition";
import { pxToBlur } from "./conversionTables";
import {
  formatDataAttribute,
  formatTwigAttribute,
  formatClassAttribute,
} from "../common/commonFormatAttributes";
import { TailwindColorType, TailwindSettings } from "types";
import { Paint } from "../api_types";

const isNotEmpty = (s: string) => s !== "" && s !== null && s !== undefined;
const dropEmptyStrings = (strings: string[]) => strings.filter(isNotEmpty);

export class TailwindDefaultBuilder<T extends NormalizedNode = NormalizedNode> {
  attributes: string[] = [];
  style: string;
  data: string[];
  styleSeparator: string = "";
  node: T;
  settings: TailwindSettings;

  get name() {
    return this.settings.showLayerNames ? this.node.name : "";
  }
  get visible() {
    return this.node.visible ?? true;
  }
  get isJSX() {
    return this.settings.tailwindGenerationMode === "jsx";
  }

  get needsJSXTextEscaping() {
    return this.isJSX;
  }

  get isTwigComponent() {
    return (
      this.settings.tailwindGenerationMode === "twig" &&
      this.node.type === "INSTANCE"
    );
  }

  constructor(node: T, settings: TailwindSettings) {
    this.node = node;
    this.settings = settings;
    this.styleSeparator = this.isJSX ? "," : ";";
    this.style = "";
    this.data = [];
  }

  addAttributes = (...newStyles: string[]) => {
    // Filter out empty strings and trim any extra spaces
    const cleanedStyles = dropEmptyStrings(newStyles).map((s) => s.trim());
    this.attributes.push(...cleanedStyles);
  };

  blend(): this {
    this.addAttributes(
      tailwindVisibility(this.node),
      tailwindRotation(this.node),
      tailwindOpacity(this.settings, this.node),
      tailwindBlendMode(this.node),
    );

    return this;
  }

  commonPositionStyles(): this {
    this.size();
    this.autoLayoutPadding();
    this.position();
    this.blend();
    return this;
  }

  commonShapeStyles(): this {
    this.customColor(this.node.fills, "bg");
    this.radius();
    this.shadow();
    this.border();
    this.blur();
    return this;
  }

  radius(): this {
    this.addAttributes(tailwindBorderRadius(this.settings, this.node));
    return this;
  }

  border(): this {
    if ("strokes" in this.node) {
      const { isOutline, property } = tailwindBorderWidth(
        this.settings,
        this.node,
      );
      this.addAttributes(property);
      this.customColor(this.node.strokes, isOutline ? "outline" : "border");
    }

    return this;
  }

  position(): this {
    const { node } = this;
    if ("children" in node && node.children[0]?.stackingIndex != null)
      this.addAttributes("isolate");
    if (node.stackingIndex != null)
      this.addAttributes(`z-[${node.stackingIndex}]`);
    if (node.negativeSpacingBefore != null) {
      const margin = node.parent?.layoutMode === "HORIZONTAL" ? "ms" : "mt";
      this.addAttributes(
        `${margin}-[${numberToFixedString(node.negativeSpacingBefore)}px]`,
      );
    }
    for (const [property, value] of Object.entries(webGridStyles(node))) {
      this.addAttributes(
        property === "display"
          ? "grid"
          : `[${property}:${value.replaceAll(" ", "_")}]`,
      );
    }
    if (commonIsAbsolutePosition(node)) {
      const { x, y } = getCommonPositionValue(node, this.settings);

      const parsedX = numberToFixedString(x);
      const parsedY = numberToFixedString(y);
      if (parsedX === "0") {
        this.addAttributes(`left-0`);
      } else {
        this.addAttributes(`left-[${parsedX}px]`);
      }
      if (parsedY === "0") {
        this.addAttributes(`top-0`);
      } else {
        this.addAttributes(`top-[${parsedY}px]`);
      }

      this.addAttributes(`absolute`);
    } else if (node.type === "GROUP" || (node as any).isRelative) {
      this.addAttributes("relative");
    }
    return this;
  }

  /**
   * https://tailwindcss.com/docs/text-color/
   * example: text-blue-500
   * example: text-opacity-25
   * example: bg-blue-500
   */
  customColor(paint: ReadonlyArray<Paint>, kind: TailwindColorType): this {
    if (this.visible) {
      let gradient = "";
      if (kind === "bg") {
        gradient = tailwindGradientFromFills(this.settings, paint);

        // Add background blend mode class if applicable
        const blendModeClass = tailwindBackgroundBlendMode(paint);
        if (blendModeClass) {
          this.addAttributes(blendModeClass);
        }
      }
      if (gradient) {
        this.addAttributes(gradient);
      } else {
        this.addAttributes(tailwindColorFromFills(this.settings, paint, kind));
      }
    }
    return this;
  }

  /**
   * https://tailwindcss.com/docs/box-shadow/
   * example: shadow
   */
  shadow(): this {
    this.addAttributes(tailwindShadow(this.settings, this.node));
    return this;
  }

  // must be called before Position, because of the hasFixedSize attribute.
  size(): this {
    const { node } = this;
    const { width, height, constraints } = tailwindSizePartial(
      this.settings,
      node,
    );

    if (node.type === "TEXT") {
      switch (node.textAutoResize) {
        case "WIDTH_AND_HEIGHT":
          break;
        case "HEIGHT":
          this.addAttributes(width);
          break;
        case "NONE":
        case "TRUNCATE":
          this.addAttributes(width, height);
          break;
      }
    } else {
      this.addAttributes(width, height);
    }

    // Add any min/max constraints
    if (constraints) {
      this.addAttributes(constraints);
    }

    return this;
  }

  autoLayoutPadding(): this {
    if ("paddingLeft" in this.node) {
      this.addAttributes(...tailwindPadding(this.settings, this.node));
    }
    return this;
  }

  blur() {
    const { node } = this;
    if ("effects" in node && node.effects.length > 0) {
      const blur = node.effects.find(
        (e) => e.type === "LAYER_BLUR" && e.visible,
      );
      if (blur && "radius" in blur) {
        const blurValue = pxToBlur(this.settings, blur.radius / 2);
        if (blurValue) {
          this.addAttributes(
            blurValue === "blur" ? "blur" : `blur-${blurValue}`,
          ); // If blur value is 8, it will be "blur". Otherwise, it will be "blur-sm", "blur-md", etc. or "blur-[Xpx]"
        }
      }

      const backgroundBlur = node.effects.find(
        (e) => e.type === "BACKGROUND_BLUR" && e.visible,
      );
      if (backgroundBlur && "radius" in backgroundBlur) {
        const backgroundBlurValue = pxToBlur(
          this.settings,
          backgroundBlur.radius / 2,
        );
        if (backgroundBlurValue) {
          this.addAttributes(
            `backdrop-blur${
              backgroundBlurValue ? `-${backgroundBlurValue}` : ""
            }`,
          );
        }
      }
    }
  }

  addData(label: string, value?: string): this {
    const attribute = formatDataAttribute(label, value);
    this.data.push(attribute);
    return this;
  }

  build(additionalAttr = ""): string {
    if (additionalAttr) {
      this.addAttributes(additionalAttr);
    }

    if (this.name) {
      this.addData("layer", this.name.trim());
    }

    if ("componentProperties" in this.node && this.node.componentProperties) {
      Object.entries(this.node.componentProperties)
        ?.map((prop) => {
          if (
            prop[1].type === "VARIANT" ||
            prop[1].type === "BOOLEAN" ||
            (this.isTwigComponent && prop[1].type === "TEXT")
          ) {
            const cleanName = prop[0]
              .split("#")[0]
              .replace(/\s+/g, "-")
              .toLowerCase();

            return this.isTwigComponent
              ? formatTwigAttribute(cleanName, String(prop[1].value))
              : formatDataAttribute(cleanName, String(prop[1].value));
          }
          return "";
        })
        .filter(Boolean)
        .sort()
        .forEach((d) => this.data.push(d));
    }

    const classes = [
      this.name && stringToClassName(this.name),
      prefixUtilities(this.attributes.filter(Boolean).join(" "), this.settings),
    ].filter(Boolean);
    const classNames = formatClassAttribute(classes, this.isJSX);
    const styles = this.style.length > 0 ? ` style="${this.style}"` : "";
    const dataAttributes = this.data.join("");

    return `${dataAttributes}${classNames}${styles}`;
  }

  reset(): void {
    this.attributes = [];
    this.data = [];
    this.style = "";
  }
}
