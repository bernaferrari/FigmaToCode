import { isAbsoluteChild } from "../common/autoLayoutLayers";
import type { PluginSettings } from "types";
import { isLikelyIcon } from "./iconDetection";
import { assertSelectionSize } from "../common/selectionSize";
import type { NormalizedNode } from "../normalizedNode";
import {
  normalizeLayer,
  type ExportedLayer,
  type ParentLayer,
} from "./pluginLayer";
import { readTextSegments } from "./pluginText";
import {
  collectNodeColorVariables,
  resolveLayerColorVariables,
  type VariableNames,
} from "./pluginColorVariables";

interface ReadContext {
  settings: PluginSettings;
  isCurrent: () => boolean;
  names: Map<string, number>;
  variables: VariableNames;
}

async function processNodePair(
  raw: ExportedLayer,
  figmaNode: SceneNode,
  context: ReadContext,
  parent?: ParentLayer,
): Promise<NormalizedNode | null> {
  if (!context.isCurrent()) return null;
  // The REST and plugin APIs use different names for the same layer.
  if (raw.type === "REGULAR_POLYGON") raw = { ...raw, type: "POLYGON" };
  if (raw.id !== figmaNode.id || raw.type !== figmaNode.type)
    throw new Error("Mismatched Figma layer export");
  if (raw.visible === false || raw.type === "SLICE") return null;

  const { settings, names, variables } = context;
  const { node, canvasTransform } = normalizeLayer(
    raw,
    figmaNode,
    names,
    parent,
  );
  if (figmaNode.type === "TEXT" && node.type === "TEXT") {
    node.styledTextSegments = await readTextSegments(
      figmaNode,
      node.uniqueName,
      settings.useColorVariables ? variables : undefined,
    );
    node.textAutoResize ||= "NONE";
  }

  node.canBeFlattened =
    settings.embedVectors &&
    !parent?.node.canBeFlattened &&
    isLikelyIcon(figmaNode);
  if (settings.useColorVariables)
    await resolveLayerColorVariables(node, variables);

  if ("children" in node && "children" in figmaNode) {
    node.children = await processChildren(
      raw.children ?? [],
      figmaNode.children,
      context,
      { node, canvasTransform },
    );
    applyChildLayout(node);
  }

  if (node.canBeFlattened && settings.useColorVariables)
    node.colorVariableMappings = collectNodeColorVariables(node);
  return node;
}

export function applyChildLayout(
  node: Extract<NormalizedNode, { children: NormalizedNode[] }>,
) {
  const hasAbsolute = node.children.some(isAbsoluteChild);
  if (node.layoutMode === "NONE" || hasAbsolute) node.isRelative = true;
  const reverse = "itemReverseZIndex" in node && node.itemReverseZIndex;
  const ranked = node.layoutMode !== "NONE" && (hasAbsolute || reverse);
  const overlap =
    (node.layoutMode === "HORIZONTAL" || node.layoutMode === "VERTICAL") &&
    "itemSpacing" in node &&
    node.itemSpacing < 0 &&
    node.layoutWrap !== "WRAP" &&
    !node.primaryAxisAlignItems?.startsWith("SPACE_")
      ? node.itemSpacing
      : 0;
  if (ranked || overlap) {
    let hasFlowSibling = false;
    const siblings = node.children;
    siblings.forEach((child, index) => {
      if (ranked)
        child.stackingIndex = reverse ? siblings.length - 1 - index : index;
      if (overlap && !isAbsoluteChild(child)) {
        if (hasFlowSibling) child.negativeSpacingBefore = overlap;
        hasFlowSibling = true;
      }
    });
  }
}

async function processChildren(
  children: ExportedLayer[],
  liveChildren: readonly SceneNode[],
  context: ReadContext,
  parent: ParentLayer,
) {
  const byId = new Map(liveChildren.map((child) => [child.id, child]));
  const result: NormalizedNode[] = [];
  for (const child of children) {
    if (!context.isCurrent()) break;
    const live = byId.get(child.id);
    if (!live) continue;
    const converted = await processNodePair(child, live, context, parent);
    if (converted) result.push(converted);
  }
  return result;
}

export async function nodesToJSON(
  nodes: readonly SceneNode[],
  settings: PluginSettings,
  isCurrent = () => true,
  restExports?: readonly object[],
): Promise<NormalizedNode[]> {
  assertSelectionSize(nodes);
  const context: ReadContext = {
    settings,
    isCurrent,
    names: new Map(),
    variables: new Map(),
  };
  const exports =
    restExports ??
    (await Promise.all(
      nodes.map((node) => node.exportAsync({ format: "JSON_REST_V1" })),
    ));
  const result: NormalizedNode[] = [];
  for (const [index, exported] of exports.entries()) {
    if (!isCurrent()) return [];
    if (
      !("document" in exported) ||
      !exported.document ||
      typeof exported.document !== "object" ||
      !("name" in exported.document) ||
      typeof exported.document.name !== "string"
    ) {
      throw new Error(`Invalid REST export for layer ${nodes[index].id}`);
    }
    const converted = await processNodePair(
      exported.document as ExportedLayer,
      nodes[index],
      context,
    );
    if (converted) result.push(converted);
  }
  return isCurrent() ? result : [];
}
