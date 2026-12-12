import { nativeMask } from "../common/nativeMasks";
import { unsupportedLayerMessage } from "../common/layerSupport";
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
import { getVisibleNodes } from "../common/nodeVisibility";
import { getPlaceholderImage } from "../common/images";
import { getCommonRadius } from "../common/commonRadius";
import { swiftuiBackground } from "./builderImpl/swiftuiColor";
import { swiftuiBorder } from "./builderImpl/swiftuiBorder";
import { shapeOutline } from "../common/shapeOutline";
import {
  swiftuiOutline,
  swiftOutlineSource,
} from "./builderImpl/swiftuiOutline";
import { needsSwiftFreeform } from "../common/freeformLayout";
import { swiftVariableFontSource } from "./swiftuiVariableFont";
import {
  responsiveSelection,
  responsiveVariant,
} from "../common/responsiveSelection";
import {
  swiftFreeformSource,
  swiftPlacementSource,
  swiftuiFreeform,
} from "./swiftuiFreeform";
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
  reportWarning?: (message: string) => void;
  usesFlow: boolean;
  settings: PluginSettings;
  textStyles: string[];
  usesGrid: boolean;
  usesLineHeight: boolean;
  usesVariableFonts: boolean;
  usesUnevenCorners: boolean;
  usesOutline: boolean;
  usesFreeform: boolean;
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
  reportWarning?: (message: string) => void,
): string => {
  const context = {
    reportWarning,
    settings,
    textStyles,
    usesGrid: false,
    usesFlow: false,
    usesLineHeight: false,
    usesVariableFonts: false,
    usesUnevenCorners: false,
    usesOutline: false,
    usesFreeform: false,
  };
  // SwiftUI mirrors both stacks and custom Layout placements in RTL locales.
  // Figma coordinates and asymmetric insets are relative to the physical left.
  const physicalLayout = "\n  .environment(\\.layoutDirection, .leftToRight)";
  const responsive = responsiveSelection(sceneNode);
  const result = responsive
    ? `ViewThatFits(in: .horizontal) {\n${indentString(
        responsive.variants
          .map(({ node, width }, index) => {
            const view =
              swiftuiWidgetGenerator(context, [responsiveVariant(node)], 0) ||
              "EmptyView()";
            return index
              ? `${view}\n  .frame(minWidth: ${width}, idealWidth: ${width}, maxWidth: .infinity, alignment: .topLeading)`
              : view;
          })
          .reverse()
          .join("\n"),
      )}\n}${physicalLayout}`
    : sceneNode
        .map((node) => {
          const root = swiftuiWidgetGenerator(context, [node], 0);
          return root && "children" in node ? root + physicalLayout : root;
        })
        .filter(Boolean)
        .join("\n");

  if (context.usesLineHeight) textStyles.push(swiftLineHeightSource);
  if (context.usesVariableFonts) textStyles.push(swiftVariableFontSource);
  const helpers = [
    context.usesGrid && swiftGridLayoutSource,
    context.usesFlow && swiftFlowLayoutSource,
    context.usesLineHeight && swiftLineHeightSource,
    context.usesVariableFonts && swiftVariableFontSource,
    context.usesUnevenCorners && swiftRoundedRectangleSource,
    context.usesOutline && swiftOutlineSource,
    (context.usesFreeform || context.usesGrid) && swiftPlacementSource,
    context.usesFreeform && swiftFreeformSource,
  ].filter((source): source is string => typeof source === "string");
  const helper = helpers.map((source) => "\n\nprivate " + source).join("");
  switch (context.settings.swiftUIGenerationMode) {
    case "snippet":
      return helpers.length
        ? `{ () -> AnyView in\n${indentString(helpers.join("\n\n"))}\n  return AnyView(Group {\n${indentString(result, 4)}\n  })\n}()`
        : result;
    case "struct": {
      const body = result || "EmptyView()";
      const name = stringToClassName(
        responsive?.name ?? sceneNode[0]?.name ?? "Layer",
      );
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
  externallyPlaced = false,
): string => {
  // filter non visible nodes. This is necessary at this step because conversion already happened.
  const visibleSceneNode = getVisibleNodes(sceneNode);
  let comp: string[] = [];

  visibleSceneNode.forEach((node) => {
    switch (node.type) {
      case "RECTANGLE":
      case "ELLIPSE":
      case "LINE":
        comp.push(swiftuiContainer(context, node, "", externallyPlaced));
        break;
      case "STAR":
      case "POLYGON":
      case "VECTOR":
      case "BOOLEAN_OPERATION":
        if (shapeOutline(node))
          comp.push(swiftuiContainer(context, node, "", externallyPlaced));
        else context.reportWarning?.(unsupportedLayerMessage(node, "SwiftUI"));
        break;
      case "GROUP":
      case "SECTION":
        comp.push(swiftuiGroup(context, node, indentLevel, externallyPlaced));
        break;
      case "FRAME":
      case "INSTANCE":
      case "COMPONENT":
      case "COMPONENT_SET":
      case "SLOT":
        comp.push(swiftuiFrame(context, node, indentLevel, externallyPlaced));
        break;
      case "TEXT":
        comp.push(swiftuiText(context, node, externallyPlaced));
        break;
      case "SLICE":
        break;
      default:
        context.reportWarning?.(unsupportedLayerMessage(node, "SwiftUI"));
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
  externallyPlaced = false,
): string => {
  // ignore the view when size is zero or less
  // while technically it shouldn't get less than 0, due to rounding errors,
  // it can get to values like: -0.000004196293048153166
  if (node.width < 0 || node.height < 0) {
    return stack;
  }

  const image = getSwiftUIImage(context, node);
  const outline = shapeOutline(node);
  const outlineShape = outline ? swiftuiOutline(outline) : "";
  context.usesOutline ||= Boolean(outline);
  let kind = "";
  if (image && stack) {
    kind = generateSwiftViewCode("ZStack", {}, `${image}\n${stack}`);
  } else if (image) {
    kind = image;
  } else if (outlineShape) {
    kind = "Color.clear";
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
  const shape = outlineShape || (ellipse ? "Ellipse()" : rounded);
  const background =
    image || outline?.strokeOnly ? "" : swiftuiBackground(node);
  const clips =
    (ellipse && !outlineShape) ||
    Boolean(image) ||
    ("clipsContent" in node && node.clipsContent);
  const borders = swiftuiBorder(node, shape || "Rectangle()", outline) ?? [];
  if (rounded && !("all" in radius) && (background || clips || borders.length))
    context.usesUnevenCorners = true;

  if (background)
    builder.pushModifier([
      "background",
      outlineShape
        ? `${outlineShape}.fill(${background}${outline?.evenOdd ? ", style: FillStyle(eoFill: true)" : ""})`
        : rounded
          ? `${rounded}.fill(${background})`
          : background,
    ]);
  if (clips) {
    if (outline?.evenOdd)
      builder.pushModifier([
        "clipShape",
        `${shape}, style: FillStyle(eoFill: true)`,
      ]);
    else builder.clipContent(shape);
  }
  for (const border of borders) builder.pushModifier(["overlay", border]);

  const result = builder
    .commonPositionStyles(node, externallyPlaced)
    .effects(node)
    .build(kind === stack ? -2 : 0);

  return result;
};

const getSwiftUIImage = (
  context: RenderContext,
  node: NormalizedNode,
): string => {
  const mode = context.settings.imagePlaceholderMode;
  if (!mode || mode === "remote" || !("fills" in node)) {
    return "";
  }

  const fills = node.fills;
  const fill = Array.isArray(fills)
    ? [...fills].reverse().find((candidate) => candidate.visible !== false)
    : undefined;
  if (!fill || fill.type !== "IMAGE") {
    return "";
  }

  const imageName = getPlaceholderImage(node.width, node.height, node.id, mode);
  return `Image("${imageName}")\n  .resizable()`;
};

const swiftuiGroup = (
  context: RenderContext,
  node: NormalizedNode<"GROUP"> | NormalizedNode<"SECTION">,
  indentLevel: number,
  externallyPlaced: boolean,
): string => {
  if (node.children.some(nativeMask)) {
    context.usesFreeform = context.usesOutline = true;
    return swiftuiContainer(
      context,
      node,
      swiftuiFreeform(node, (child) =>
        swiftuiWidgetGenerator(context, [child], indentLevel + 1, true),
      ),
      externallyPlaced,
    );
  }
  const children = widgetGeneratorWithLimits(context, node, indentLevel);
  return swiftuiContainer(
    context,
    node,
    children ? generateSwiftViewCode("ZStack", {}, children) : `ZStack() { }`,
    externallyPlaced,
  );
};

const swiftuiText = (
  context: RenderContext,
  node: NormalizedNode<"TEXT">,
  externallyPlaced: boolean,
): string => {
  const result = new SwiftuiTextBuilder().createText(node);
  if (result.usesLineHeight) context.usesLineHeight = true;
  if (result.usesVariableFonts) context.usesVariableFonts = true;
  context.textStyles.push(result.build());

  return result.commonPositionStyles(node, externallyPlaced).build();
};

const swiftuiFrame = (
  context: RenderContext,
  node: NormalizedFrame,
  indentLevel: number,
  externallyPlaced: boolean,
): string => {
  if (node.layoutMode === "GRID" && node.grid) {
    context.usesGrid = true;
    return swiftuiContainer(
      context,
      node,
      swiftuiGrid(node, node.grid, (child) =>
        swiftuiWidgetGenerator(context, [child], indentLevel + 1),
      ),
      externallyPlaced,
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
    return swiftuiContainer(context, node, stack, externallyPlaced);
  }
  const hasMasks = node.children.some(nativeMask);
  if (hasMasks || needsSwiftFreeform(node)) {
    context.usesFreeform = true;
    context.usesOutline ||= hasMasks;
    return swiftuiContainer(
      context,
      node,
      swiftuiFreeform(node, (child) =>
        swiftuiWidgetGenerator(context, [child], indentLevel + 1, true),
      ),
      externallyPlaced,
    );
  }
  return swiftuiContainer(
    context,
    node,
    createDirectionalStack(
      widgetGeneratorWithLimits(context, node, indentLevel),
      node,
    ),
    externallyPlaced,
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
