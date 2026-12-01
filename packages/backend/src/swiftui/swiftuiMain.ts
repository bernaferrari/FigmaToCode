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
  };
  const result = swiftuiWidgetGenerator(context, sceneNode, 0);

  if (context.usesLineHeight) textStyles.push(swiftLineHeightSource);
  const helpers = [
    context.usesGrid && swiftGridLayoutSource,
    context.usesFlow && swiftFlowLayoutSource,
    context.usesLineHeight && swiftLineHeightSource,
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
  floating: string = "",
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

  const reverse = "itemReverseZIndex" in node && node.itemReverseZIndex;
  // Background layers paint in reverse modifier order.
  if (floating && reverse)
    builder.pushModifier(["background", floating + ", alignment: .topLeading"]);
  if (!image) builder.shapeBackground(node);
  if (floating && !reverse)
    builder.pushModifier(["overlay", floating + ", alignment: .topLeading"]);
  if (node.type === "ELLIPSE") builder.pushModifier(["clipShape", "Ellipse()"]);
  else if (image || ("clipsContent" in node && node.clipsContent))
    builder.clipContent();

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
    const flow: string[] = [],
      overlays: string[] = [];
    for (const child of getVisibleNodes(node.children)) {
      if (
        "layoutPositioning" in child &&
        child.layoutPositioning === "ABSOLUTE"
      ) {
        const view = swiftuiWidgetGenerator(
          context,
          [{ ...child, layoutPositioning: "AUTO" }],
          indentLevel + 1,
        );
        if (view)
          overlays.push(
            view +
              `\n  .offset(x: ${numberToFixedString(child.x)}, y: ${numberToFixedString(child.y)})`,
          );
      } else {
        const view = swiftuiWidgetGenerator(context, [child], indentLevel + 1);
        if (view)
          flow.push(
            customFlow
              ? swiftFlowChild(child, node.layoutMode === "HORIZONTAL", view)
              : view,
          );
      }
    }
    const stack = customFlow
      ? swiftuiFlow(node, flow)
      : createDirectionalStack(stackChildren(flow, node), node);
    const floating = overlays.length
      ? generateSwiftViewCode(
          "ZStack",
          { alignment: ".topLeading" },
          overlays.join("\n"),
        )
      : "";
    return swiftuiContainer(context, node, stack, floating);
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
