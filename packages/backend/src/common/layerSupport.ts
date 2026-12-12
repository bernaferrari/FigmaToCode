import type { Framework } from "types";
import type { NormalizedNode } from "../normalizedNode";
import { shapeOutline } from "./shapeOutline";
import { webCanRenderOutline } from "./webOutline";

const sharedLayers = new Set<NormalizedNode["type"]>([
  "COMPONENT",
  "COMPONENT_SET",
  "ELLIPSE",
  "FRAME",
  "GROUP",
  "INSTANCE",
  "LINE",
  "RECTANGLE",
  "SECTION",
  "SLOT",
  "TEXT",
]);

export function isWebFramework(framework: Framework): boolean {
  return framework === "HTML" || framework === "Tailwind";
}

export function unsupportedLayerMessage(
  node: NormalizedNode,
  framework: Framework,
): string {
  return `${node.name || node.id}: ${framework} cannot export this ${node.type.toLowerCase().replaceAll("_", " ")} layer.`;
}

export function canRenderLayer(
  node: NormalizedNode,
  framework: Framework,
  embedVectors: boolean,
): boolean {
  if (sharedLayers.has(node.type)) return true;
  if (isWebFramework(framework))
    return (
      node.type === "VECTOR" ||
      Boolean(embedVectors && node.canBeFlattened) ||
      webCanRenderOutline(node)
    );
  return (
    ((framework === "Flutter" || framework === "Compose") &&
      (node.type === "STAR" || node.type === "POLYGON")) ||
    Boolean(shapeOutline(node))
  );
}
