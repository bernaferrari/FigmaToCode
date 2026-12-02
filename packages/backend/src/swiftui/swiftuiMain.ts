import { isAbsoluteChild } from "../common/autoLayoutLayers";
import type { NormalizedAutoLayout } from "../normalizedNode";
import type { NormalizedNode, NormalizedFrame } from "../normalizedNode";
import { indentString } from "../common/indentString";
import {
  stringToClassName,
  numberToFixedString,
} from "../common/numToAutoFixed";
import {
  SwiftuiTextBuilder,
  swiftLineHeightSource,
} from "./swiftuiTextBuilder";
import { SwiftuiDefaultBuilder } from "./swiftuiDefaultBuilder";
import { PluginSettings } from "types";
import { addWarning } from "../common/commonConversionWarnings";
import { getVisibleNodes } from "../common/nodeVisibility";
import { getPlaceholderImage } from "../common/images";
import { getCommonRadius } from "../common/commonRadius";
import { swiftuiBackground } from "./builderImpl/swiftuiColor";
import { swiftuiBorder } from "./builderImpl/swiftuiBorder";
import {
  swiftuiRoundedRectangle,
  swiftRoundedRectangleSource,
} from "./builderImpl/swiftuiRoundedRectangle";

import { swiftuiGrid, swiftGridLayoutSource } from "./swiftuiGrid";

import {
  needsSwiftFlow,
  swiftFlowChild,
  swiftFlowLayoutSource,
  swiftuiFlow,
} from "./swiftuiFlow";

type RenderContext = {
  usesFlow: boolean;
  settings: PluginSettings;
  textStyles: string[];
  usesGrid: boolean;
  usesLineHeight: boolean;
  usesUnevenCorners: boolean;
};

const getStructTemplate = (name: string, injectCode: string): string =>
  `import SwiftUI

struct ${name}: View {
  var body: some View {
    ${indentString(injectCode, 4).trimStart()};
  }
}`;

const getPreviewTemplate = (injectCode: string): string =>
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
  const context = {
    settings,
    textStyles,
    usesGrid: false,
    usesFlow: false,
    usesLineHeight: false,
    usesUnevenCorners: false,
  };
  const result = swiftuiWidgetGenerator(context, sceneNode, 0);

  if (context.usesLineHeight) textStyles.push(swiftLineHeightSource);
  const helpers = [
    context.usesGrid && swiftGridLayoutSource,
    context.usesFlow && swiftFlowLayoutSource,
    context.usesLineHeight && swiftLineHeightSource,
    context.usesUnevenCorners && swiftRoundedRectangleSource,
  ].filter((source): source is string => typeof source === "string");
  const helper = helpers.map((source) => "\n\nprivate " + source).join("");
  switch (context.settings.swiftUIGenerationMode) {
    case "snippet":
      return helpers.length
        ? `{ () -> AnyView in\n${indentString(helpers.join("\n\n"))}\n  return AnyView(Group {\n${indentString(result, 4)}\n  })\n}()`
        : result;
    case "struct": {
      const body = result || "EmptyView()";
      const name = stringToClassName(sceneNode[0]?.name ?? "Layer");
      // A layer named Rectangle must not resolve Rectangle() to its own body.
      const references = new RegExp(`\\b${name}\\b`);
      const reserved = ["Any", "Self", "Type", "Protocol", "View"];
      const typeReferences = (body + helper).replace(
        /"(?:\\.|[^"\\\n])*"/g,
        "",
      );
      const collision =
        reserved.includes(name) || references.test(typeReferences);
      return (
        getStructTemplate(collision ? name + "FigmaView" : name, body) + helper
      );
    }
    case "preview":
      return getPreviewTemplate(result || "EmptyView()") + helper;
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

  const radius = getCommonRadius(node);
  const ellipse = node.type === "ELLIPSE";
  const rounded = ellipse ? "" : swiftuiRoundedRectangle(radius);
  const shape = ellipse ? "Ellipse()" : rounded;
  const background = image ? "" : swiftuiBackground(node);
  const clips =
    ellipse || Boolean(image) || ("clipsContent" in node && node.clipsContent);
  const borders = swiftuiBorder(node, shape || "Rectangle()") ?? [];
  if (rounded && !("all" in radius) && (background || clips || borders.length))
    context.usesUnevenCorners = true;

  if (background)
    builder.pushModifier([
      "background",
      rounded ? `${rounded}.fill(${background})` : background,
    ]);
  if (clips) builder.clipContent(shape);
  for (const border of borders) builder.pushModifier(["overlay", border]);

  const result = builder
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
  if (result.usesLineHeight) context.usesLineHeight = true;
  context.textStyles.push(result.build());

  return result.commonPositionStyles(node).build();
};

const swiftuiFrame = (
  context: RenderContext,
  node: NormalizedFrame,
  indentLevel: number,
): string => {
  if (node.layoutMode === "GRID" && node.grid) {
    context.usesGrid = true;
    return swiftuiContainer(
      context,
      node,
      swiftuiGrid(node, node.grid, (child) =>
        swiftuiWidgetGenerator(context, [child], indentLevel + 1),
      ),
    );
  }
  if (node.layoutMode === "HORIZONTAL" || node.layoutMode === "VERTICAL") {
    const customFlow = needsSwiftFlow(node);
    context.usesFlow ||= customFlow;
    const children: string[] = [];
    for (const child of getVisibleNodes(node.children)) {
      const absolute = isAbsoluteChild(child);
      const view = swiftuiWidgetGenerator(
        context,
        [absolute ? { ...child, layoutPositioning: "AUTO" } : child],
        indentLevel + 1,
      );
      if (view)
        children.push(customFlow ? swiftFlowChild(child, node, view) : view);
    }
    const stack = customFlow
      ? swiftuiFlow(node, children)
      : createDirectionalStack(stackChildren(children, node), node);
    return swiftuiContainer(context, node, stack);
  }
  return swiftuiContainer(
    context,
    node,
    createDirectionalStack(
      widgetGeneratorWithLimits(context, node, indentLevel),
      node,
    ),
  );
};

function stackChildren(children: string[], node: NormalizedFrame): string {
  const spacer = "Spacer(minLength: 0)";
  if (!children.length) return "";
  const mainSizing =
    node.layoutMode === "HORIZONTAL"
      ? node.layoutSizingHorizontal
      : node.layoutSizingVertical;
  // Spacers would expand a hugging frame to the width or height offered by its parent.
  if (mainSizing === "HUG") return children.join("\n");
  switch (node.primaryAxisAlignItems) {
    case "SPACE_BETWEEN":
      return children.join(`\n${spacer}\n`);
    case "SPACE_AROUND":
    case "SPACE_EVENLY": {
      // Around leaves half as much space at the edges as between adjacent items.
      const gap =
        node.primaryAxisAlignItems === "SPACE_AROUND"
          ? spacer + "\n" + spacer
          : spacer;
      return [spacer, children.join(`\n${gap}\n`), spacer].join("\n");
    }
    default:
      return children.join("\n");
  }
}

const createDirectionalStack = (
  children: string,
  inferredAutoLayout: NormalizedAutoLayout,
): string => {
  if (inferredAutoLayout.layoutMode !== "NONE") {
    return generateSwiftViewCode(
      inferredAutoLayout.layoutMode === "HORIZONTAL" ? "HStack" : "VStack",
      {
        alignment: getLayoutAlignment(inferredAutoLayout),
        spacing: inferredAutoLayout.primaryAxisAlignItems?.startsWith("SPACE_")
          ? 0
          : (inferredAutoLayout.itemSpacing ?? 0),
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
      return inferredAutoLayout.layoutMode === "HORIZONTAL"
        ? ".firstTextBaseline"
        : ".leading";
    case "CENTER":
      return "";
  }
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
