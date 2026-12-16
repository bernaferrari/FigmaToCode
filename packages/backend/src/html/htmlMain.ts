import { unsupportedLayerMessage } from "../common/layerSupport";
import { exportedTextLineLimit } from "../common/commonTextHeightSpacing";
import { webLinkTargets } from "../common/textLinks";
import { renderWebParagraphs } from "../common/webParagraphs";
import { webTextDirection } from "../common/webGrid";
import { renderWebLayers } from "../common/webMasks";
import { previewBounds } from "../common/paintedOutsets";
import { webStrokeLine } from "../common/webLine";
import { vectorPlaceholderMessage, webOutline } from "../common/webOutline";
import { webImageNeedsBackground } from "../common/webAbsoluteLayout";
import {
  renderResponsiveWebSelection,
  responsiveSelection,
  responsiveStyleElement,
} from "../common/responsiveSelection";
import { embeddedSvg } from "../common/embeddedSvg";
import { formatStyleAttribute } from "../common/commonFormatAttributes";
import {
  generateStyledComponents,
  getReactComponentName,
  getCollectedCSS,
  type CSSCollection,
  type HtmlRenderContext,
} from "./htmlStyles";
import type { NormalizedNode, NormalizedFrame } from "../normalizedNode";
import { indentString } from "../common/indentString";
import { backgroundStyles } from "./builderImpl/htmlColor";
import { HtmlTextBuilder } from "./htmlTextBuilder";
import { HtmlDefaultBuilder } from "./htmlDefaultBuilder";
import { htmlAutoLayoutProps } from "./builderImpl/htmlAutoLayout";
import { formatWithJSX } from "../common/parseJSX";
import { PluginSettings, HTMLPreview } from "types";
import { renderAndAttachSVG } from "../altNodes/altNodeUtils";
import { getVisibleNodes } from "../common/nodeVisibility";
import {
  exportNodeAsBase64PNG,
  getPlaceholderImage,
  nodeHasImageFill,
} from "../common/images";

// Define better type for the output
export interface HtmlOutput {
  html: string;
  css?: string;
  textStyles: string;
  entry?: string;
}

// Define HTML generation modes for better type safety
export type HtmlGenerationMode =
  | "html"
  | "jsx"
  | "styled-components"
  | "svelte";

// Generate component code based on the specified mode
function generateComponentCode(
  html: string,
  componentName: string,
  mode: HtmlGenerationMode,
  cssCollection: CSSCollection,
  responsiveCSS?: string,
): string {
  switch (mode) {
    case "styled-components":
      return generateReactComponent(
        html,
        componentName,
        cssCollection,
        responsiveCSS,
      );
    case "svelte":
      return generateSvelteComponent(html, cssCollection, responsiveCSS);
    case "html":
    case "jsx":
    default:
      if (!responsiveCSS) return html;
      const style = responsiveStyleElement(responsiveCSS, mode === "jsx");
      return mode === "jsx"
        ? `<>\n${style}\n${html}\n</>`
        : style + "\n" + html;
  }
}

// Generate React component from HTML, with optional styled-components
function generateReactComponent(
  html: string,
  componentName: string,
  cssCollection: CSSCollection,
  responsiveCSS?: string,
): string {
  const styledComponentsCode = generateStyledComponents(cssCollection);

  const body = !html
    ? "null"
    : responsiveCSS
      ? `<>\n${responsiveStyleElement(responsiveCSS, true)}\n${html}\n</>`
      : html;

  const imports = [
    'import React from "react";',
    'import styled from "styled-components";',
  ];

  return `${imports.join("\n")}
${styledComponentsCode ? `\n${styledComponentsCode}` : ""}

export const ${componentName} = () => {
  return (
${indentString(body, 4)}
  );
};`;
}

// Generate Svelte component from the collected styles and HTML
function generateSvelteComponent(
  html: string,
  cssCollection: CSSCollection,
  responsiveCSS?: string,
): string {
  // Build CSS classes similar to styled-components but for Svelte
  const cssRules: string[] = [];

  Object.entries(cssCollection).forEach(([className, { styles }]) => {
    if (!styles.length) return;

    // Always use class selector to avoid conflicts
    cssRules.push(
      `.${className} {\n  ${styles.join(";\n  ")}${styles.length ? ";" : ""}\n}`,
    );
  });

  if (responsiveCSS) cssRules.push(responsiveCSS);
  return `${html}

<style>
${cssRules.join("\n\n")}
</style>`;
}

export const htmlMain = async (
  sceneNode: Array<NormalizedNode>,
  settings: PluginSettings,
  isPreview = false,
  reportWarning?: (message: string) => void,
  previewImage?: HtmlRenderContext["previewImage"],
): Promise<HtmlOutput> => {
  const selection = !isPreview ? responsiveSelection(sceneNode) : undefined;
  const componentName = getReactComponentName(
    selection?.name ?? sceneNode[0]?.uniqueName ?? sceneNode[0]?.name,
  );
  const context: HtmlRenderContext = {
    ...settings,
    preview: isPreview,
    previewImage,
    reportWarning,
    linkTargets: webLinkTargets(sceneNode, settings.embedVectors),
    segments: [],
    cssCollection: Object.create(null),
    classNameCounters: new Map(),
    componentNameCounters: new Map([[componentName, 0]]),
  };
  const responsive =
    selection &&
    (await renderResponsiveWebSelection(selection, (node) =>
      htmlWidgetGenerator([node], context),
    ));
  let htmlContent =
    responsive?.markup ?? (await htmlWidgetGenerator(sceneNode, context));
  // remove the initial \n that is made in Container.
  if (htmlContent.length > 0 && htmlContent.startsWith("\n")) {
    htmlContent = htmlContent.slice(1, htmlContent.length);
  }

  const mode = settings.htmlGenerationMode;
  const html = generateComponentCode(
    (mode === "jsx" || mode === "styled-components") &&
      !responsive &&
      sceneNode.length > 1 &&
      htmlContent
      ? `<>\n${htmlContent}\n</>`
      : htmlContent,
    componentName,
    mode,
    context.cssCollection,
    responsive?.css,
  );
  return {
    html,
    ...(mode === "styled-components" ? { entry: componentName } : {}),
    textStyles: formatTextStyles(context),
    ...(mode === "html" && Object.keys(context.cssCollection).length
      ? { css: getCollectedCSS(context.cssCollection) }
      : {}),
  };
};

export const generateHTMLPreview = async (
  nodes: NormalizedNode[],
  settings: PluginSettings,
  reportWarning?: (message: string) => void,
  previewImage?: HtmlRenderContext["previewImage"],
): Promise<HTMLPreview> => {
  const visible = getVisibleNodes(nodes);
  const previews = await Promise.all(
    visible.map(async (node) => {
      const { html } = await htmlMain(
        [node],
        { ...settings, htmlGenerationMode: "html" },
        true,
        reportWarning,
        previewImage,
      );
      // Figma bakes rotation into exported SVGs. Their wrapper has no CSS transform.
      const svgBounds =
        settings.embedVectors && node.canBeFlattened && node.svg
          ? node.absoluteBoundingBox
          : undefined;
      const { left, top, width, height } = previewBounds(
        svgBounds
          ? {
              ...node,
              width: svgBounds.width,
              height: svgBounds.height,
              rotation: 0,
              cumulativeRotation: 0,
              reflected: false,
            }
          : node,
      );
      const content = `<div style="position: relative; width: ${width}px; height: ${height}px"><div style="position: absolute; left: ${left}px; top: ${top}px; width: ${node.width}px; height: ${node.height}px">${html}</div></div>`;
      return { width, height, content: html ? content : "" };
    }),
  );
  return {
    size: {
      width: visible.reduce((width, node) => Math.max(width, node.width), 0),
      height: visible.reduce((sum, node) => sum + node.height, 0),
    },
    viewport: {
      width: previews.reduce(
        (width, preview) => Math.max(width, preview.width),
        0,
      ),
      height: previews.reduce((sum, preview) => sum + preview.height, 0),
    },
    content: previews.map((preview) => preview.content).join(""),
  };
};

const htmlWidgetGenerator = async (
  sceneNode: ReadonlyArray<NormalizedNode>,
  settings: HtmlRenderContext,
): Promise<string> => {
  return renderWebLayers(
    sceneNode,
    convertNode(settings),
    settings.htmlGenerationMode === "jsx" ||
      settings.htmlGenerationMode === "styled-components",
    settings.reportWarning,
  );
};

const convertNode =
  (settings: HtmlRenderContext) => async (node: NormalizedNode) => {
    if (settings.embedVectors && node.canBeFlattened) {
      const altNode = await renderAndAttachSVG(node);
      const svg = embeddedSvg(
        altNode,
        settings.htmlGenerationMode === "jsx" ||
          settings.htmlGenerationMode === "styled-components",
      );
      if (svg) return htmlWrapSVG(altNode, settings, svg);
    }

    const outline = webOutline(
      node,
      settings.htmlGenerationMode === "jsx" ||
        settings.htmlGenerationMode === "styled-components",
    );
    if (settings.embedVectors && node.canBeFlattened) {
      if (outline || node.type !== "VECTOR")
        settings.reportWarning?.(
          `${node.name}: Could not embed the SVG. A fallback is shown when available.`,
        );
    }

    if (outline)
      return new HtmlDefaultBuilder(node, settings)
        .commonPositionStyles()
        .buildElement(outline);

    switch (node.type) {
      case "RECTANGLE":
      case "ELLIPSE":
        return await htmlContainer(node, "", [], settings);
      case "GROUP":
        return htmlContainer(
          node,
          await htmlWidgetGenerator(node.children, settings),
          [],
          settings,
        );
      case "FRAME":
      case "COMPONENT":
      case "INSTANCE":
      case "COMPONENT_SET":
      case "SLOT":
        return await htmlFrame(node, settings);
      case "SECTION":
        return await htmlSection(node, settings);
      case "TEXT":
        return htmlText(node, settings);
      case "LINE":
        return htmlLine(node, settings);
      case "VECTOR":
        settings.reportWarning?.(
          vectorPlaceholderMessage(node, settings.embedVectors),
        );
        return await htmlContainer(node, "", [], settings);
      default:
        settings.reportWarning?.(unsupportedLayerMessage(node, "HTML"));
        return "";
    }
  };

const htmlWrapSVG = (
  node: NormalizedNode,
  settings: HtmlRenderContext,
  svg: string,
): string => {
  const builder = new HtmlDefaultBuilder(node, settings)
    .addData("svg-wrapper")
    .position();

  // The SVG content already has the var() references, so we don't need
  // to add inline CSS variables in most cases. The browser will use the fallbacks
  // if the variables aren't defined in the CSS.

  return builder.buildElement(`\n${indentString(svg)}`);
};

// For htmlText and htmlContainer, use the htmlGenerationMode to determine styling approach
const htmlText = (
  node: NormalizedNode<"TEXT">,
  settings: HtmlRenderContext,
): string => {
  const layoutBuilder = new HtmlTextBuilder(node, settings)
    .commonPositionStyles()
    .textTrim()
    .textAlignHorizontal()
    .textLayout();

  const styledHtml = layoutBuilder.getTextSegments(node);
  settings.segments.push(...styledHtml);

  const inline = layoutBuilder.useInlineStyles;
  const first = node.styledTextSegments?.[0];
  const styleOnContainer =
    inline && styledHtml.length === 1 && styledHtml[0].tag === "span";
  if (styleOnContainer) layoutBuilder.addStyles(...styledHtml[0].styles);
  else if (first) layoutBuilder.paragraphFont(first);
  const jsx = layoutBuilder.isJSX || layoutBuilder.useStyledComponents;
  const paragraphs = renderWebParagraphs(
    node.styledTextSegments ?? [],
    styledHtml.map(({ lines }) => lines),
    (text, index) => {
      const { tag, styles, className, componentName } = styledHtml[index];
      if (styleOnContainer) return text;
      const element = componentName ?? tag;
      const attributes = inline
        ? formatStyleAttribute(styles, layoutBuilder.isJSX)
        : className && !componentName
          ? ` class="${className}"`
          : "";
      return `<${element}${attributes}>${text}</${element}>`;
    },
    settings.linkTargets,
    jsx,
  );
  let content = paragraphs.markup;
  const lines = exportedTextLineLimit(node);
  if (lines) {
    const tag = paragraphs.structured ? "div" : "span";
    const clampStyles = [
      formatWithJSX("display", jsx, "-webkit-box"),
      formatWithJSX("-webkit-box-orient", jsx, "vertical"),
      formatWithJSX("-webkit-line-clamp", jsx, String(lines)),
      formatWithJSX("overflow", jsx, "hidden"),
    ];
    content = `<${tag}${formatStyleAttribute(clampStyles, jsx)}>${content}</${tag}>`;
  }
  return layoutBuilder.buildElement(content, "div", webTextDirection(node));
};

const htmlFrame = async (
  node: NormalizedFrame,
  settings: HtmlRenderContext,
): Promise<string> => {
  const childrenStr = await htmlWidgetGenerator(node.children, settings);

  if (node.layoutMode === "HORIZONTAL" || node.layoutMode === "VERTICAL") {
    const rowColumn = htmlAutoLayoutProps(node, settings);
    return await htmlContainer(node, childrenStr, rowColumn, settings);
  }

  // node.layoutMode === "NONE" && node.children.length > 1
  // children needs to be absolute
  return await htmlContainer(node, childrenStr, [], settings);
};

// properties named propSomething always take care of ","
// sometimes a property might not exist, so it doesn't add ","
const htmlContainer = async (
  node: NormalizedNode,
  children: string,
  additionalStyles: string[] = [],
  settings: HtmlRenderContext,
): Promise<string> => {
  // A zero-size layer can still position children or occupy a layout slot.
  if (node.width < 0 || node.height < 0) {
    return children;
  }

  let image = "";
  let rasterized = false;
  const embedsImage =
    !settings.previewImage &&
    settings.embedImages &&
    settings.framework === "HTML";
  const exportsAsset = typeof settings.imagePlaceholderMode === "object";
  if (nodeHasImageFill(node)) {
    if (settings.previewImage) {
      image = (await settings.previewImage(node)) ?? "";
      rasterized = Boolean(image);
    } else if (embedsImage) {
      try {
        image = await exportNodeAsBase64PNG(node);
        rasterized = true;
      } catch {
        settings.reportWarning?.(
          `${node.name}: Could not embed the image fill. A placeholder is shown.`,
        );
      }
    }
    if (!image) {
      image = getPlaceholderImage(
        node.width,
        node.height,
        node.id,
        settings.imagePlaceholderMode,
      );
      rasterized = exportsAsset;
    }
  }
  const builder = new HtmlDefaultBuilder(
    image ? { ...node, fills: [] } : node,
    settings,
  )
    .commonPositionStyles()
    .commonShapeStyles();

  let tag = "div";
  let src = "";
  if (image && !rasterized && node.fills.length > 1) {
    builder.addStyles(
      ...backgroundStyles(node.fills, builder.isJSX, image, node),
    );
  } else if (image) {
    const useBackground = webImageNeedsBackground(node, settings);
    if (useBackground) {
      const jsx = builder.isJSX;
      builder.addStyles(
        formatWithJSX("background-image", jsx, `url(${image})`),
        formatWithJSX("background-size", jsx, "100% 100%"),
        formatWithJSX("background-repeat", jsx, "no-repeat"),
      );
    } else {
      tag = "img";
      builder.addStyles(formatWithJSX("display", builder.isJSX, "block"));
      src = ` src="${image}" alt=""`;
    }
  }

  builder.addStyles(...additionalStyles);
  return builder.buildElement(
    children ? `${indentString(children)}\n` : "",
    tag,
    src,
  );
};

const htmlSection = async (
  node: NormalizedNode<"SECTION">,
  settings: HtmlRenderContext,
): Promise<string> => {
  const childrenStr = await htmlWidgetGenerator(node.children, settings);
  const builder = new HtmlDefaultBuilder(node, settings)
    .size()
    .position()
    .applyFillsToStyle(node.fills, "background");

  return builder.buildElement(
    childrenStr ? `${indentString(childrenStr)}\n` : "",
  );
};

const htmlLine = (
  node: NormalizedNode<"LINE">,
  settings: HtmlRenderContext,
): string => {
  const builder = new HtmlDefaultBuilder(node, settings)
    .commonPositionStyles()
    .shadow();
  builder.blur();
  return builder.buildElement(
    webStrokeLine(node, builder.isJSX || builder.useStyledComponents),
  );
};

const formatTextStyles = (settings: HtmlRenderContext) => {
  const result = settings.segments
    .map(({ text, styles }) => `// ${text}\n${styles.join(";\n")}`)
    .join("\n---\n");

  if (!result) {
    return "// No text styles in this selection";
  }
  return result;
};
