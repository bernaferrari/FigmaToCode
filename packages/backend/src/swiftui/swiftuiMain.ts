import type { NormalizedAutoLayout } from "../normalizedNode";
import type { NormalizedNode, NormalizedFrame } from "../normalizedNode";
import { indentString } from "../common/indentString";
import {
  stringToClassName,
  numberToFixedString,
} from "../common/numToAutoFixed";
import { SwiftuiTextBuilder } from "./swiftuiTextBuilder";
import { SwiftuiDefaultBuilder } from "./swiftuiDefaultBuilder";
import { PluginSettings } from "types";
import { addWarning } from "../common/commonConversionWarnings";
import { getVisibleNodes } from "../common/nodeVisibility";
import { getPlaceholderImage } from "../common/images";

type RenderContext = { settings: PluginSettings; textStyles: string[] };

const getStructTemplate = (name: string, injectCode: string): string =>
  `struct ${name}: View {
  var body: some View {
    ${indentString(injectCode, 4).trimStart()};
  }
}`;

const getPreviewTemplate = (name: string, injectCode: string): string =>
  `import SwiftUI

struct ContentView: View {
  var body: some View {
    ${indentString(injectCode, 4).trimStart()};
  }
}

struct ContentView_Previews: PreviewProvider {
  static var previews: some View {
    ContentView()
  }
}`;

export const swiftuiMain = (
  sceneNode: Array<NormalizedNode>,
  settings: PluginSettings,
  textStyles: string[] = [],
): string => {
  const context = { settings, textStyles };
  let result = swiftuiWidgetGenerator(context, sceneNode, 0);

  switch (context.settings.swiftUIGenerationMode) {
    case "snippet":
      return result;
    case "struct":
      // result = generateWidgetCode("Column", { children: [result] });
      return getStructTemplate(stringToClassName(sceneNode[0].name), result);
    case "preview":
      // result = generateWidgetCode("Column", { children: [result] });
      return getPreviewTemplate(stringToClassName(sceneNode[0].name), result);
  }

  // remove the initial \n that is made in Container.
  if (result.length > 0 && result.startsWith("\n")) {
    result = result.slice(1, result.length);
  }

  return result;
};

const swiftuiWidgetGenerator = (
  context: RenderContext,
  sceneNode: ReadonlyArray<NormalizedNode>,
  indentLevel: number,
): string => {
  // filter non visible nodes. This is necessary at this step because conversion already happened.
  const visibleSceneNode = getVisibleNodes(sceneNode);
  let comp: string[] = [];

  visibleSceneNode.forEach((node) => {
    switch (node.type) {
      case "RECTANGLE":
      case "ELLIPSE":
      case "LINE":
        comp.push(swiftuiContainer(context, node));
        break;
      case "GROUP":
      case "SECTION":
        comp.push(swiftuiGroup(context, node, indentLevel));
        break;
      case "FRAME":
      case "INSTANCE":
      case "COMPONENT":
      case "COMPONENT_SET":
      case "SLOT":
        comp.push(swiftuiFrame(context, node, indentLevel));
        break;
      case "TEXT":
        comp.push(swiftuiText(context, node));
        break;
      case "VECTOR":
        addWarning("VectorNodes are not supported in SwiftUI");
        break;
      case "SLICE":
      default:
        break;
    }
  });

  return comp.join("\n");
};

// properties named propSomething always take care of ","
// sometimes a property might not exist, so it doesn't add ","
export const swiftuiContainer = (
  context: RenderContext,
  node: NormalizedNode,
  stack: string = "",
): string => {
  // ignore the view when size is zero or less
  // while technically it shouldn't get less than 0, due to rounding errors,
  // it can get to values like: -0.000004196293048153166
  if (node.width < 0 || node.height < 0) {
    return stack;
  }

  const image = getSwiftUIImage(context, node);
  let kind = "";
  if (image && stack) {
    kind = generateSwiftViewCode("ZStack", {}, `${image}\n${stack}`);
  } else if (image) {
    kind = image;
  } else if (node.type === "RECTANGLE" || node.type === "LINE") {
    kind = "Rectangle()";
  } else if (node.type === "ELLIPSE") {
    kind = "Ellipse()";
  } else {
    kind = stack;
  }

  const builder = new SwiftuiDefaultBuilder(kind);
  if (!image) {
    builder.shapeForeground(node);
  }

  builder.autoLayoutPadding(node).size(node);

  if (image) {
    builder.clipContent();
  } else {
    builder.shapeBackground(node);
  }

  const result = builder
    .cornerRadius(node)
    .shapeBorder(node)
    .commonPositionStyles(node)
    .effects(node)
    .build(kind === stack ? -2 : 0);

  return result;
};

const getSwiftUIImage = (
  context: RenderContext,
  node: NormalizedNode,
): string => {
  if (context.settings.imagePlaceholderMode !== "asset" || !("fills" in node)) {
    return "";
  }

  const fills = node.fills;
  const fill = Array.isArray(fills)
    ? [...fills].reverse().find((candidate) => candidate.visible !== false)
    : undefined;
  if (!fill || fill.type !== "IMAGE") {
    return "";
  }

  addWarning("Image fills are exported as project assets");
  const imageName = getPlaceholderImage(
    node.width,
    node.height,
    node.id,
    "asset",
  );
  const scaling =
    fill.scaleMode === "FIT"
      ? ".scaledToFit()"
      : fill.scaleMode === "STRETCH"
        ? ""
        : ".scaledToFill()";

  return [`Image("${imageName}")`, ".resizable()", scaling]
    .filter(Boolean)
    .join("\n  ");
};

const swiftuiGroup = (
  context: RenderContext,
  node: NormalizedNode<"GROUP"> | NormalizedNode<"SECTION">,
  indentLevel: number,
): string => {
  const children = widgetGeneratorWithLimits(context, node, indentLevel);
  return swiftuiContainer(
    context,
    node,
    children ? generateSwiftViewCode("ZStack", {}, children) : `ZStack() { }`,
  );
};

const swiftuiText = (
  context: RenderContext,
  node: NormalizedNode<"TEXT">,
): string => {
  const result = new SwiftuiTextBuilder().createText(node);
  context.textStyles.push(result.build());

  return result.commonPositionStyles(node).build();
};

const swiftuiFrame = (
  context: RenderContext,
  node: NormalizedFrame,
  indentLevel: number,
): string => {
  const children = widgetGeneratorWithLimits(
    context,
    node,
    node.children.length > 1 ? indentLevel + 1 : indentLevel,
  );

  const anyStack = createDirectionalStack(children, node);
  return swiftuiContainer(context, node, anyStack);
};

const createDirectionalStack = (
  children: string,
  inferredAutoLayout: NormalizedAutoLayout,
): string => {
  if (inferredAutoLayout.layoutMode !== "NONE") {
    return generateSwiftViewCode(
      inferredAutoLayout.layoutMode === "HORIZONTAL" ? "HStack" : "VStack",
      {
        alignment: getLayoutAlignment(inferredAutoLayout),
        spacing: getSpacing(inferredAutoLayout),
      },
      children,
    );
  } else {
    return generateSwiftViewCode("ZStack", {}, children);
  }
};

const getLayoutAlignment = (
  inferredAutoLayout: NormalizedAutoLayout,
): string => {
  switch (inferredAutoLayout.counterAxisAlignItems) {
    case "MIN":
      return inferredAutoLayout.layoutMode === "VERTICAL" ? ".leading" : ".top";
    case "MAX":
      return inferredAutoLayout.layoutMode === "VERTICAL"
        ? ".trailing"
        : ".bottom";
    case "BASELINE":
      return ".firstTextBaseline";
    case "CENTER":
      return "";
  }
};

const getSpacing = (inferredAutoLayout: NormalizedAutoLayout): number => {
  const defaultSpacing = 10;
  return Math.round(inferredAutoLayout.itemSpacing) !== defaultSpacing
    ? inferredAutoLayout.itemSpacing
    : defaultSpacing;
};

export const generateSwiftViewCode = (
  className: string,
  properties: Record<string, string | number>,
  children: string,
): string => {
  const propertiesArray = Object.entries(properties)
    .filter(([, value]) => value !== "")
    .map(
      ([key, value]) =>
        `${key}: ${typeof value === "number" ? numberToFixedString(value) : value}`,
    );

  const compactPropertiesArray = propertiesArray.join(", ");
  if (compactPropertiesArray.length > 60) {
    const formattedProperties = propertiesArray.join(",\n");
    return `${className}(\n${formattedProperties}\n) {${indentString(
      children,
    )}\n}`;
  }

  return `${className}(${compactPropertiesArray}) {\n${indentString(
    children,
  )}\n}`;
};

// todo should the plugin manually Group items? Ideally, it would detect the similarities and allow a ForEach.
const widgetGeneratorWithLimits = (
  context: RenderContext,
  node: NormalizedNode & { children: NormalizedNode[] },
  indentLevel: number,
) => {
  if (node.children.length < 10) {
    // standard way
    return swiftuiWidgetGenerator(context, node.children, indentLevel);
  }

  const groups: string[] = [];
  for (let i = 0; i < node.children.length; i += 10) {
    const children = swiftuiWidgetGenerator(
      context,
      node.children.slice(i, i + 10),
      indentLevel,
    );
    groups.push(`Group {\n${indentString(children)}\n}`);
  }
  return groups.join("\n");
};
