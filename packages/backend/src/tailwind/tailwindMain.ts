import { unsupportedLayerMessage } from "../common/layerSupport";
import { webStrokeLine } from "../common/webLine";
import { vectorPlaceholderMessage, webOutline } from "../common/webOutline";
import { webImageNeedsBackground } from "../common/webAbsoluteLayout";
import { embeddedSvg } from "../common/embeddedSvg";
import { webTextTag } from "../common/webText";
import { exportedTextLineLimit } from "../common/commonTextHeightSpacing";
import { webLinkTargets } from "../common/textLinks";
import { renderWebParagraphs } from "../common/webParagraphs";
import { webTextDirection } from "../common/webGrid";
import { renderWebLayers } from "../common/webMasks";
import {
  renderResponsiveWebSelection,
  responsiveSelection,
  responsiveStyleElement,
} from "../common/responsiveSelection";
import { prefixUtilities } from "types/src/tailwindPrefix";
import {
  formatClassAttribute,
  formatStyleAttribute,
} from "../common/commonFormatAttributes";
import type { NormalizedNode, NormalizedFrame } from "../normalizedNode";
import { backgroundStyles } from "../html/builderImpl/htmlColor";
import { indentString } from "../common/indentString";
import { getPlaceholderImage, nodeHasImageFill } from "../common/images";
import { TailwindTextBuilder } from "./tailwindTextBuilder";
import { TailwindDefaultBuilder } from "./tailwindDefaultBuilder";
import { tailwindAutoLayoutProps } from "./builderImpl/tailwindAutoLayout";
import { renderAndAttachSVG } from "../altNodes/altNodeUtils";
import { PluginSettings, TailwindSettings } from "types";

export type TailwindTextStyle = { style: string; text: string };
type RenderContext = TailwindSettings & {
  textStyles: TailwindTextStyle[];
  reportWarning?: (message: string) => void;
  linkTargets: ReadonlySet<string>;
};
const SELF_CLOSING_TAGS = ["img"];

export const tailwindMain = async (
  sceneNode: Array<NormalizedNode>,
  settings: PluginSettings,
  textStyles: TailwindTextStyle[] = [],
  reportWarning?: (message: string) => void,
): Promise<string> => {
  const context: RenderContext = {
    ...settings,
    textStyles,
    reportWarning,
    linkTargets: webLinkTargets(sceneNode, settings.embedVectors),
  };
  const selection = responsiveSelection(sceneNode);
  const responsive =
    selection &&
    (await renderResponsiveWebSelection(selection, (node) =>
      tailwindWidgetGenerator([node], context),
    ));
  let result =
    responsive?.markup ?? (await tailwindWidgetGenerator(sceneNode, context));

  // Remove the initial newline that is made in Container
  if (result.startsWith("\n")) {
    result = result.slice(1);
  }
  if (responsive) {
    const jsx = settings.tailwindGenerationMode === "jsx";
    const style = responsiveStyleElement(responsive.css, jsx);
    result = jsx ? `<>\n${style}\n${result}\n</>` : style + "\n" + result;
  }

  if (
    !responsive &&
    settings.tailwindGenerationMode === "jsx" &&
    sceneNode.length > 1 &&
    result
  )
    result = `<>\n${result}\n</>`;

  // Generated Symfony component tags contain no Twig expressions. Preserve
  // any delimiters authored in Figma as literal HTML text or attribute values.
  return settings.tailwindGenerationMode === "twig"
    ? result.replace(/\{(?=[{%#])/g, "&#123;")
    : result;
};

const tailwindWidgetGenerator = async (
  sceneNode: ReadonlyArray<NormalizedNode>,
  settings: RenderContext,
): Promise<string> => {
  return renderWebLayers(
    sceneNode,
    convertNode(settings),
    settings.tailwindGenerationMode === "jsx",
    settings.reportWarning,
  );
};

const convertNode =
  (settings: RenderContext) =>
  async (node: NormalizedNode): Promise<string> => {
    if (settings.embedVectors && node.canBeFlattened) {
      const altNode = await renderAndAttachSVG(node);
      const svg = embeddedSvg(
        altNode,
        settings.tailwindGenerationMode === "jsx",
      );
      if (svg) return tailwindWrapSVG(altNode, settings, svg);
    }

    const outline = webOutline(node, settings.tailwindGenerationMode === "jsx");
    if (settings.embedVectors && node.canBeFlattened) {
      if (outline || node.type !== "VECTOR")
        settings.reportWarning?.(
          `${node.name}: Could not embed the SVG. A fallback is shown when available.`,
        );
    }

    if (outline)
      return `\n<div${new TailwindDefaultBuilder(node, settings).commonPositionStyles().build()}>${outline}</div>`;

    switch (node.type) {
      case "RECTANGLE":
      case "ELLIPSE":
        return tailwindContainer(node, "", "", settings);
      case "GROUP":
        return tailwindContainer(
          node,
          await tailwindWidgetGenerator(node.children, settings),
          "",
          settings,
        );
      case "FRAME":
      case "COMPONENT":
      case "INSTANCE":
      case "COMPONENT_SET":
      case "SLOT":
        return tailwindFrame(node, settings);
      case "TEXT":
        return tailwindText(node, settings);
      case "LINE":
        return tailwindLine(node, settings);
      case "SECTION":
        return tailwindSection(node, settings);
      case "VECTOR":
        settings.reportWarning?.(
          vectorPlaceholderMessage(node, settings.embedVectors),
        );
        return tailwindContainer(node, "", "", settings);
      default:
        settings.reportWarning?.(unsupportedLayerMessage(node, "Tailwind"));
    }
    return "";
  };

const tailwindWrapSVG = (
  node: NormalizedNode,
  settings: RenderContext,
  svg: string,
): string => {
  const builder = new TailwindDefaultBuilder(node, settings)
    .addData("svg-wrapper")
    .position();

  return `\n<div${builder.build()}>\n${indentString(svg)}</div>`;
};

export const tailwindText = (
  node: NormalizedNode<"TEXT">,
  settings: RenderContext,
): string => {
  const layoutBuilder = new TailwindTextBuilder(node, settings)
    .commonPositionStyles()
    .textAlignHorizontal()
    .textLayout();

  const styledHtml = layoutBuilder.getTextSegments(node);
  settings.textStyles.push(
    ...styledHtml.map((segment) => ({
      ...segment,
      style: prefixUtilities(segment.style, settings),
    })),
  );

  const inline =
    styledHtml.length === 1 &&
    webTextTag(styledHtml[0].openTypeFeatures) === "span";
  if (inline) layoutBuilder.addAttributes(styledHtml[0].style);
  else {
    const first = node.styledTextSegments?.[0];
    if (first) layoutBuilder.paragraphFont(first);
  }
  const paragraphs = renderWebParagraphs(
    node.styledTextSegments ?? [],
    styledHtml.map(({ lines }) => lines),
    (text, index) => {
      const segment = styledHtml[index];
      if (inline) return text;
      const tag = webTextTag(segment.openTypeFeatures);
      // Restore native script alignment after Tailwind Preflight's positional reset.
      const script =
        tag === "sup"
          ? " static align-super"
          : tag === "sub"
            ? " static align-sub"
            : "";
      const classes = formatClassAttribute(
        [prefixUtilities(segment.style + script, settings)],
        layoutBuilder.isJSX,
      );
      return `<${tag}${classes}>${text}</${tag}>`;
    },
    settings.linkTargets,
    layoutBuilder.isJSX,
  );
  let content = paragraphs.markup;

  const lines = exportedTextLineLimit(node);
  if (lines) {
    const clamp = lines <= 6 ? `line-clamp-${lines}` : `line-clamp-[${lines}]`;
    const classes = formatClassAttribute(
      [prefixUtilities(clamp, settings)],
      layoutBuilder.isJSX,
    );
    const tag = paragraphs.structured ? "div" : "span";
    content = `<${tag}${classes}>${content}</${tag}>`;
  }
  return `\n<div${layoutBuilder.build()}${webTextDirection(node)}>${content}</div>`;
};

const tailwindFrame = async (
  node: NormalizedFrame,
  settings: RenderContext,
): Promise<string> => {
  if (node.type === "INSTANCE" && isTwigComponentNode(node, settings)) {
    return tailwindTwigComponentInstance(node, settings);
  }

  const childrenStr = await tailwindWidgetGenerator(node.children, settings);

  const clipsContentClass =
    node.clipsContent && "children" in node && node.children.length > 0
      ? "overflow-clip"
      : "";
  let layoutProps = "";

  if (node.layoutMode === "HORIZONTAL" || node.layoutMode === "VERTICAL") {
    layoutProps = tailwindAutoLayoutProps(settings, node, node);
  }

  // Combine classes properly, ensuring no extra spaces
  const combinedProps = [layoutProps, clipsContentClass]
    .filter(Boolean)
    .join(" ");

  return tailwindContainer(node, childrenStr, combinedProps, settings);
};

const tailwindTwigComponentInstance = async (
  node: NormalizedNode<"INSTANCE">,
  settings: RenderContext,
): Promise<string> => {
  const attributes = new TailwindDefaultBuilder(node, settings, true).build();
  const content = await tailwindWidgetGenerator(
    node.children.filter(isTwigContentNode),
    settings,
  );
  const tag = `twig:${node.name}`;
  return content
    ? `\n<${tag}${attributes}>${indentString(content)}\n</${tag}>`
    : `\n<${tag}${attributes} />`;
};

const isTwigComponentNode = (
  node: NormalizedNode<"INSTANCE">,
  settings: TailwindSettings,
): boolean => {
  return (
    settings.tailwindGenerationMode === "twig" &&
    !node.name.startsWith("HTML:") &&
    /^[A-Za-z][\w-]*(?::[A-Za-z][\w-]*)*$/.test(node.name) &&
    !isTwigContentNode(node)
  );
};

const isTwigContentNode = (node: NormalizedNode): boolean => {
  return (
    (node.type === "FRAME" || node.type === "INSTANCE") &&
    node.name.startsWith("TwigContent")
  );
};

export const tailwindContainer = (
  node: NormalizedNode,
  children: string,
  additionalAttr: string,
  settings: RenderContext,
): string => {
  // Ignore the view when size is zero or less
  if (node.width < 0 || node.height < 0) {
    return children;
  }

  // The downloaded PNG includes every visible paint, including overlays.
  // Exclude those paints from CSS so the browser doesn't apply them twice.
  const hasImage = nodeHasImageFill(node);
  const builder = new TailwindDefaultBuilder(
    hasImage ? { ...node, fills: [] } : node,
    settings,
  )
    .commonPositionStyles()
    .commonShapeStyles();

  let tag = "div";
  let src = "";
  if (hasImage) {
    const imageURL = getPlaceholderImage(
      node.width,
      node.height,
      node.id,
      settings.imagePlaceholderMode,
    );

    if (
      typeof settings.imagePlaceholderMode !== "object" &&
      node.fills.length > 1
    ) {
      src = formatStyleAttribute(
        backgroundStyles(node.fills, builder.isJSX, imageURL, node),
        builder.isJSX,
      );
    } else if (!webImageNeedsBackground(node, settings)) {
      tag = "img";
      src = ` src="${imageURL}" alt=""`;
    } else {
      builder.addAttributes(`bg-[url(${imageURL})]`);
      builder.addAttributes("bg-[length:100%_100%] bg-no-repeat");
    }
  }

  const build = builder.build(additionalAttr);

  // Generate appropriate HTML
  if (children) {
    return `\n<${tag}${build}${src}>${indentString(children)}\n</${tag}>`;
  } else if (
    SELF_CLOSING_TAGS.includes(tag) ||
    settings.tailwindGenerationMode === "jsx"
  ) {
    return `\n<${tag}${build}${src} />`;
  } else {
    return `\n<${tag}${build}${src}></${tag}>`;
  }
};

export const tailwindLine = (
  node: NormalizedNode<"LINE">,
  settings: RenderContext,
): string => {
  const builder = new TailwindDefaultBuilder(node, settings)
    .commonPositionStyles()
    .shadow();
  builder.blur();
  const stroke = webStrokeLine(node, builder.isJSX, () => {
    builder.customColor(node.strokes, "text");
    return "currentColor";
  });
  return `\n<div${builder.build()}>${stroke}</div>`;
};

export const tailwindSection = async (
  node: NormalizedNode<"SECTION">,
  settings: RenderContext,
): Promise<string> => {
  const childrenStr = await tailwindWidgetGenerator(node.children, settings);
  const builder = new TailwindDefaultBuilder(node, settings)
    .size()
    .position()
    .customColor(node.fills, "bg");

  const build = builder.build();
  return childrenStr
    ? `\n<div${build}>${indentString(childrenStr)}\n</div>`
    : `\n<div${build}></div>`;
};

export const tailwindCodeGenTextStyles = (
  textStyles: TailwindTextStyle[],
): string => {
  if (textStyles.length === 0) {
    return "// No text styles in this selection";
  }

  return textStyles
    .map((style) => `// ${style.text}\n${style.style.split(" ").join("\n")}`)
    .join("\n---\n");
};
