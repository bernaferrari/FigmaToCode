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
import { addWarning } from "../common/commonConversionWarnings";

const selfClosingTags = ["img"];

// Define better type for the output
export interface HtmlOutput {
  html: string;
  css?: string;
  textStyles: string;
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
  sceneNode: Array<NormalizedNode>,
  mode: HtmlGenerationMode,
  cssCollection: CSSCollection,
): string {
  switch (mode) {
    case "styled-components":
      return generateReactComponent(html, sceneNode, cssCollection);
    case "svelte":
      return generateSvelteComponent(html, cssCollection);
    case "html":
    case "jsx":
    default:
      return html;
  }
}

// Generate React component from HTML, with optional styled-components
function generateReactComponent(
  html: string,
  sceneNode: Array<NormalizedNode>,
  cssCollection: CSSCollection,
): string {
  const styledComponentsCode = generateStyledComponents(cssCollection);

  const componentName = getReactComponentName(sceneNode[0]);
  const body = sceneNode.length === 1 ? html : `<>\n${html}\n</>`;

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

  return `${html}

<style>
${cssRules.join("\n\n")}
</style>`;
}

export const htmlMain = async (
  sceneNode: Array<NormalizedNode>,
  settings: PluginSettings,
  isPreview: boolean = false,
): Promise<HtmlOutput> => {
  const context: HtmlRenderContext = {
    ...settings,
    preview: isPreview,
    segments: [],
    cssCollection: Object.create(null),
    classNameCounters: new Map(),
    componentNameCounters: new Map([[getReactComponentName(sceneNode[0]), 0]]),
  };
  let htmlContent = await htmlWidgetGenerator(sceneNode, context);
  // remove the initial \n that is made in Container.
  if (htmlContent.length > 0 && htmlContent.startsWith("\n")) {
    htmlContent = htmlContent.slice(1, htmlContent.length);
  }

  const mode = settings.htmlGenerationMode;
  const html = generateComponentCode(
    htmlContent,
    sceneNode,
    mode,
    context.cssCollection,
  );
  return {
    html,
    textStyles: formatTextStyles(context),
    ...(mode === "html" && Object.keys(context.cssCollection).length
      ? { css: getCollectedCSS(context.cssCollection) }
      : {}),
  };
};

export const generateHTMLPreview = async (
  nodes: NormalizedNode[],
  settings: PluginSettings,
): Promise<HTMLPreview> => {
  let result = await htmlMain(
    nodes,
    {
      ...settings,
      htmlGenerationMode: "html",
    },
    nodes.length > 1 ? false : true,
  );

  if (nodes.length > 1) {
    result.html = `<div style="width: 100%; height: 100%">${result.html}</div>`;
  }

  return {
    size: {
      width: Math.max(...nodes.map((node) => node.width)),
      height: nodes.reduce((sum, node) => sum + node.height, 0),
    },
    content: result.html,
  };
};

const htmlWidgetGenerator = async (
  sceneNode: ReadonlyArray<NormalizedNode>,
  settings: HtmlRenderContext,
): Promise<string> => {
  // filter non visible nodes. This is necessary at this step because conversion already happened.
  const promiseOfConvertedCode = getVisibleNodes(sceneNode).map(
    convertNode(settings),
  );
  const code = (await Promise.all(promiseOfConvertedCode)).join("");
  return code;
};

const convertNode =
  (settings: HtmlRenderContext) => async (node: NormalizedNode) => {
    if (settings.embedVectors && node.canBeFlattened) {
      const altNode = await renderAndAttachSVG(node);
      if (altNode.svg) {
        return htmlWrapSVG(altNode, settings);
      }
    }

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
        if (!settings.embedVectors && !settings.preview) {
          addWarning("Vector is not supported");
        }
        return await htmlContainer(
          { ...node, type: "RECTANGLE" } as any,
          "",
          [],
          settings,
        );
      default:
        addWarning(`${node.type} node is not supported`);
        return "";
    }
  };

const htmlWrapSVG = (
  node: NormalizedNode,
  settings: HtmlRenderContext,
): string => {
  if (node.svg === "") return "";

  const builder = new HtmlDefaultBuilder(node, settings)
    .addData("svg-wrapper")
    .position();

  // The SVG content already has the var() references, so we don't need
  // to add inline CSS variables in most cases. The browser will use the fallbacks
  // if the variables aren't defined in the CSS.

  return `\n<div${builder.build()}>\n${indentString(node.svg ?? "")}</div>`;
};

// For htmlText and htmlContainer, use the htmlGenerationMode to determine styling approach
const htmlText = (
  node: NormalizedNode<"TEXT">,
  settings: HtmlRenderContext,
): string => {
  let layoutBuilder = new HtmlTextBuilder(node, settings)
    .commonPositionStyles()
    .textTrim()
    .textAlignHorizontal()
    .textAlignVertical();

  const styledHtml = layoutBuilder.getTextSegments(node);
  settings.segments.push(...styledHtml);

  const mode = settings.htmlGenerationMode || "html";

  // For styled-components mode
  if (mode === "styled-components") {
    // Build wrapper to store in cssCollection
    layoutBuilder.build();

    const wrapperComponentName =
      settings.cssCollection[layoutBuilder.cssClassName!]?.componentName ||
      "div";

    const content = styledHtml
      .map((style) => {
        const tag =
          style.openTypeFeatures.SUBS === true
            ? "sub"
            : style.openTypeFeatures.SUPS === true
              ? "sup"
              : "span";

        if (style.componentName) {
          return `<${style.componentName}>${style.text}</${style.componentName}>`;
        }
        return `<${tag}>${style.text}</${tag}>`;
      })
      .join("");

    return `\n<${wrapperComponentName}>${content}</${wrapperComponentName}>`;
  }

  // Standard HTML/CSS approach for HTML, React or Svelte
  let content = "";
  if (styledHtml.length === 1) {
    // For HTML and React modes, we use inline styles
    if (mode === "html" || mode === "jsx") {
      layoutBuilder.addStyles(styledHtml[0].style);
    }

    content = styledHtml[0].text;

    const additionalTag =
      styledHtml[0].openTypeFeatures.SUBS === true
        ? "sub"
        : styledHtml[0].openTypeFeatures.SUPS === true
          ? "sup"
          : "";

    if (additionalTag) {
      content = `<${additionalTag}>${content}</${additionalTag}>`;
    } else if (mode === "svelte" && styledHtml[0].className) {
      // Use span just like styled-components for consistency
      content = `<span class="${styledHtml[0].className}">${content}</span>`;
    }
  } else {
    content = styledHtml
      .map((style) => {
        // Always use span for multi-segment text in Svelte mode
        const tag =
          style.openTypeFeatures.SUBS === true
            ? "sub"
            : style.openTypeFeatures.SUPS === true
              ? "sup"
              : "span";

        // Use class name for Svelte with same approach as styled-components
        if (mode === "svelte" && style.className) {
          return `<span class="${style.className}">${style.text}</span>`;
        }

        return `<${tag}${formatStyleAttribute([style.style], mode === "jsx")}>${style.text}</${tag}>`;
      })
      .join("");
  }

  // Always use div as container to be consistent with styled-components
  return `\n<div${layoutBuilder.build()}>${content}</div>`;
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
  // ignore the view when size is zero or less
  if (node.width <= 0 || node.height <= 0) {
    return children;
  }

  const builder = new HtmlDefaultBuilder(node, settings)
    .commonPositionStyles()
    .commonShapeStyles();

  if (builder.styles || additionalStyles) {
    let tag = "div";
    let src = "";

    if (nodeHasImageFill(node)) {
      const hasChildren = "children" in node && node.children.length > 0;
      let imgUrl = "";

      if (
        settings.embedImages &&
        (settings as PluginSettings).framework === "HTML"
      ) {
        imgUrl = (await exportNodeAsBase64PNG(node, hasChildren)) ?? "";
      } else {
        imgUrl = getPlaceholderImage(
          node.width,
          node.height,
          node.id,
          settings.imagePlaceholderMode,
        );
      }

      if (hasChildren) {
        builder.addStyles(
          formatWithJSX(
            "background-image",
            settings.htmlGenerationMode === "jsx",
            `url(${imgUrl})`,
          ),
        );
      } else {
        tag = "img";
        src = ` src="${imgUrl}"`;
      }
    }

    const build = builder.build(additionalStyles, tag);
    const mode = settings.htmlGenerationMode || "html";

    // For styled-components mode
    if (mode === "styled-components" && builder.cssClassName) {
      const componentName =
        settings.cssCollection[builder.cssClassName]?.componentName;

      if (componentName) {
        if (children) {
          return `\n<${componentName}>${indentString(children)}\n</${componentName}>`;
        } else {
          return `\n<${componentName} ${src}/>`;
        }
      }
      // fallback to standard HTML if no component was created
    }

    // Standard HTML approach for HTML, React, or Svelte
    if (children) {
      return `\n<${tag}${build}${src}>${indentString(children)}\n</${tag}>`;
    } else if (
      selfClosingTags.includes(tag) ||
      settings.htmlGenerationMode === "jsx"
    ) {
      return `\n<${tag}${build}${src} />`;
    } else {
      return `\n<${tag}${build}${src}></${tag}>`;
    }
  }

  return children;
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

  if (childrenStr) {
    return `\n<div${builder.build()}>${indentString(childrenStr)}\n</div>`;
  } else {
    return `\n<div${builder.build()}></div>`;
  }
};

const htmlLine = (
  node: NormalizedNode<"LINE">,
  settings: HtmlRenderContext,
): string => {
  const builder = new HtmlDefaultBuilder(node, settings)
    .commonPositionStyles()
    .commonShapeStyles();

  return `\n<div${builder.build()}></div>`;
};

const formatTextStyles = (settings: HtmlRenderContext) => {
  const result = settings.segments
    .map(
      (style) =>
        `// ${style.text}\n${style.style.split(settings.htmlGenerationMode === "jsx" ? "," : ";").join(";\n")}`,
    )
    .join("\n---\n");

  if (!result) {
    return "// No text styles in this selection";
  }
  return result;
};
