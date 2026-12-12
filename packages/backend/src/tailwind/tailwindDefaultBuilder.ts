import { backgroundStyles } from "../html/builderImpl/htmlColor";
import { webGridStyles } from "../common/webGrid";
import { webAnchorAttribute } from "../common/textLinks";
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
import { webAbsoluteLayout } from "../common/webAbsoluteLayout";
import { pxToBlur } from "./conversionTables";
import {
  formatStyleAttribute,
  formatLayerAttributes,
  formatClassAttribute,
} from "../common/commonFormatAttributes";
import { TailwindColorType, TailwindSettings } from "types";
import { Paint } from "../api_types";

const isNotEmpty = (s: string) => s !== "" && s !== null && s !== undefined;
const dropEmptyStrings = (strings: string[]) => strings.filter(isNotEmpty);
type BuilderSettings = TailwindSettings & { linkTargets?: ReadonlySet<string> };

export class TailwindDefaultBuilder<T extends NormalizedNode = NormalizedNode> {
  attributes: string[] = [];
  private styles: string[] = [];
  private readonly data = new Map<string, string | undefined>();
  node: T;
  settings: BuilderSettings;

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

  constructor(
    node: T,
    settings: BuilderSettings,
    private readonly isTwigComponent = false,
  ) {
    this.node = node;
    this.settings = settings;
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
    const absolute = webAbsoluteLayout(node, this.settings);
    if (absolute) {
      for (const [property, value] of Object.entries(absolute.insets)) {
        if (value === undefined) continue;
        const css =
          typeof value === "number"
            ? `${numberToFixedString(value)}px`
            : value.replaceAll(" ", "_");
        this.addAttributes(
          css === "0px" ? `${property}-0` : `${property}-[${css}]`,
        );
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
        // A single background utility would discard the paints below the top one.
        if (paint?.filter((fill) => fill.visible !== false).length > 1) {
          this.styles = backgroundStyles(
            paint,
            this.isJSX,
            undefined,
            this.node,
          );
          return this;
        }
        gradient = tailwindGradientFromFills(this.settings, paint, this.node);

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

    this.addAttributes(width, height);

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
    for (const type of ["LAYER_BLUR", "BACKGROUND_BLUR"] as const) {
      const effect = this.node.effects.find(
        (e) => e.type === type && e.visible !== false,
      );
      if (!effect || !("radius" in effect) || effect.radius <= 0) continue;
      const value = pxToBlur(this.settings, effect.radius / 2);
      if (!value) continue;
      const prefix = type === "BACKGROUND_BLUR" ? "backdrop-blur" : "blur";
      this.addAttributes(value === "blur" ? prefix : `${prefix}-${value}`);
    }
  }

  addData(label: string, value?: string): this {
    this.data.set(label, value);
    return this;
  }

  build(additionalAttr = ""): string {
    if (additionalAttr) {
      this.addAttributes(additionalAttr);
    }

    if (this.name) {
      this.addData("layer", this.name.trim());
    }

    const classes = [
      this.name && stringToClassName(this.name),
      prefixUtilities(this.attributes.filter(Boolean).join(" "), this.settings),
    ].filter(Boolean);
    const classNames = formatClassAttribute(classes, this.isJSX);
    const styles = formatStyleAttribute(this.styles, this.isJSX);
    const dataAttributes = formatLayerAttributes(
      this.node,
      this.data,
      this.isTwigComponent,
    );

    return `${webAnchorAttribute(this.node.id, this.settings.linkTargets)}${dataAttributes}${classNames}${styles}`;
  }

  reset(): void {
    this.attributes = [];
    this.data.clear();
    this.styles = [];
  }
}
