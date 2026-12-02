import { textLineLimit } from "../common/commonTextHeightSpacing";
import { hasStrokeDashes } from "../common/commonStroke";
import { webTextTag } from "../common/webText";
import { prefixUtilities } from "types/src/tailwindPrefix";
import { formatClassAttribute } from "../common/commonFormatAttributes";
import type { NormalizedNode, NormalizedFrame } from "../normalizedNode";
import { retrieveTopFill } from "../common/retrieveFill";
import { indentString } from "../common/indentString";
import { addWarning } from "../common/commonConversionWarnings";
import { getVisibleNodes } from "../common/nodeVisibility";
import { getPlaceholderImage } from "../common/images";
import { TailwindTextBuilder } from "./tailwindTextBuilder";
import { TailwindDefaultBuilder } from "./tailwindDefaultBuilder";
import { tailwindAutoLayoutProps } from "./builderImpl/tailwindAutoLayout";
import { renderAndAttachSVG } from "../altNodes/altNodeUtils";
import { PluginSettings, TailwindSettings } from "types";

export type TailwindTextStyle = { style: string; text: string };
type RenderContext = TailwindSettings & { textStyles: TailwindTextStyle[] };
const SELF_CLOSING_TAGS = ["img"];

export const tailwindMain = async (
  sceneNode: Array<NormalizedNode>,
  settings: PluginSettings,
  textStyles: TailwindTextStyle[] = [],
): Promise<string> => {
  let result = await tailwindWidgetGenerator(sceneNode, {
    ...settings,
    textStyles,
  });

  // Remove the initial newline that is made in Container
  if (result.startsWith("\n")) {
    result = result.slice(1);
  }

  return result;
};

const tailwindWidgetGenerator = async (
  sceneNode: ReadonlyArray<NormalizedNode>,
  settings: RenderContext,
): Promise<string> => {
  const visibleNodes = getVisibleNodes(sceneNode);
  const promiseOfConvertedCode = visibleNodes.map(convertNode(settings));
  const code = (await Promise.all(promiseOfConvertedCode)).join("");
  return code;
};

const convertNode =
  (settings: RenderContext) =>
  async (node: NormalizedNode): Promise<string> => {
    if (settings.embedVectors && node.canBeFlattened) {
      const altNode = await renderAndAttachSVG(node);
      if (altNode.svg) {
        return tailwindWrapSVG(altNode, settings);
      }
    }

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
        if (!settings.embedVectors) {
          addWarning("Vector is not supported");
        }
        return tailwindContainer(
          { ...node, type: "RECTANGLE" } as any,
          "",
          "",
          settings,
        );
      default:
        addWarning(`${node.type} node is not supported`);
    }
    return "";
  };

const tailwindWrapSVG = (
  node: NormalizedNode,
  settings: RenderContext,
): string => {
  if (!node.svg) return "";

  const builder = new TailwindDefaultBuilder(node, settings)
    .addData("svg-wrapper")
    .position();

  return `\n<div${builder.build()}>\n${indentString(node.svg ?? "")}</div>`;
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

  let content = "";
  if (
    styledHtml.length === 1 &&
    webTextTag(styledHtml[0].openTypeFeatures) === "span"
  ) {
    layoutBuilder.addAttributes(styledHtml[0].style);
    content = styledHtml[0].text;
  } else {
    const first = node.styledTextSegments?.[0];
    if (first) layoutBuilder.paragraphFont(first);
    content = styledHtml
      .map((segment) => {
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
        return `<${tag}${classes}>${segment.text}</${tag}>`;
      })
      .join("");
  }

  const lines = textLineLimit(node);
  if (lines) {
    const clamp = lines <= 6 ? `line-clamp-${lines}` : `line-clamp-[${lines}]`;
    const classes = formatClassAttribute(
      [prefixUtilities(clamp, settings)],
      layoutBuilder.isJSX,
    );
    content = `<span${classes}>${content}</span>`;
  }
  return `\n<div${layoutBuilder.build()}>${content}</div>`;
};

const tailwindFrame = async (
  node: NormalizedFrame,
  settings: RenderContext,
): Promise<string> => {
  // Check if this is an instance and should be rendered as a Twig component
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

// Helper function to generate Twig component syntax for component instances
const tailwindTwigComponentInstance = async (
  node: NormalizedNode<"INSTANCE">,
  settings: RenderContext,
): Promise<string> => {
  // Extract component name from the instance
  const componentName = extractComponentName(node);

  // Get component properties if needed
  const builder = new TailwindDefaultBuilder(node, settings);
  // .commonPositionStyles()
  // .commonShapeStyles()
  const attributes = builder.build();

  // If we have children, process them
  let childrenStr = "";

  const embeddableChildren = node.children
    ? node.children.filter((n) => isTwigContentNode(n))
    : [];

  if (embeddableChildren.length > 0) {
    // We keep embedded components and Frame named "TwigContent"
    childrenStr = await tailwindWidgetGenerator(embeddableChildren, settings);
    return `\n<twig:${componentName}${attributes}>${indentString(childrenStr)}\n</twig:${componentName}>`;
  } else {
    // Self-closing tag if no children
    return `\n<twig:${componentName}${attributes} />`;
  }
};

const isTwigComponentNode = (
  node: NormalizedNode,
  settings: TailwindSettings,
): boolean => {
  return (
    settings.tailwindGenerationMode === "twig" &&
    node.type === "INSTANCE" &&
    !extractComponentName(node).startsWith("HTML:") &&
    !isTwigContentNode(node)
  );
};

const isTwigContentNode = (node: NormalizedNode): boolean => {
  return node.type === "INSTANCE" && node.name.startsWith("TwigContent");
};

// Helper function to extract component name from an instance
const extractComponentName = (node: NormalizedNode<"INSTANCE">): string => {
  return node.name;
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

  const builder = new TailwindDefaultBuilder(node, settings)
    .commonPositionStyles()
    .commonShapeStyles();

  // Determine if we should use img tag
  let tag = "div";
  let src = "";
  const topFill = retrieveTopFill(node.fills);

  if (topFill?.type === "IMAGE") {
    if (settings.imagePlaceholderMode !== "asset") {
      addWarning("Image fills are replaced with placeholders");
    }
    const imageURL = getPlaceholderImage(
      node.width,
      node.height,
      node.id,
      settings.imagePlaceholderMode,
    );

    if (!("children" in node) || node.children.length === 0) {
      tag = "img";
      src = ` src="${imageURL}"`;
    } else {
      builder.addAttributes(`bg-[url(${imageURL})]`);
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
  let stroke = "";
  if (
    node.strokes.length &&
    typeof node.strokeWeight === "number" &&
    node.strokeWeight > 0
  ) {
    builder.customColor(node.strokes, "text");
    const dash = hasStrokeDashes(node) ? "border-dashed" : "border-solid";
    const classes = formatClassAttribute(
      [
        prefixUtilities(
          `block -translate-y-1/2 border-t-[${node.strokeWeight}px] border-current ${dash}`,
          settings,
        ),
      ],
      builder.isJSX,
    );
    stroke = `<span${classes}></span>`;
  }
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
