import type { NormalizedNode } from "../normalizedNode";
import type { ImagePaint, Paint } from "../api_types";
import { addWarning } from "./commonConversionWarnings";
import { getExportNode } from "./exportAsyncProxy";

export const PLACEHOLDER_IMAGE_DOMAIN = "https://placehold.co";

export const getPlaceholderImage = (
  w: number,
  h = -1,
  nodeId?: string,
  mode: "remote" | "asset" = "remote",
) => {
  const _w = w.toFixed(0);
  const _h = (h < 0 ? w : h).toFixed(0);

  if (mode === "asset" && nodeId) {
    return `__FIGMA_IMAGE_${encodeURIComponent(nodeId)}__`;
  }

  return `${PLACEHOLDER_IMAGE_DOMAIN}/${_w}x${_h}`;
};

type ImageLayer = { fills: readonly Paint[] };
export const getImageFills = (node: ImageLayer): ImagePaint[] =>
  (node.fills ?? []).filter((paint) => paint.type === "IMAGE");

export const nodeHasImageFill = (node: ImageLayer) =>
  getImageFills(node).length > 0;
export const nodeHasMultipleFills = (node: ImageLayer) =>
  node.fills?.length > 1;

// Figma batches document changes, including the temporary visibility writes below.
const exportVisibility = new Map<string, boolean>();
export function isExportVisibilityChange(change: DocumentChange): boolean {
  if (
    change.type !== "PROPERTY_CHANGE" ||
    change.origin !== "LOCAL" ||
    change.node.removed ||
    !("visible" in change.node) ||
    !change.properties.every((property) => property === "visible")
  )
    return false;
  const expected = exportVisibility.get(change.id);
  if (expected === undefined) return false;
  if (expected || expected !== change.node.visible)
    exportVisibility.delete(change.id);
  return expected === change.node.visible;
}

export const exportNodeAsBase64PNG = async (
  node: NormalizedNode,
  excludeChildren: boolean,
) => {
  if (node.base64) return node.base64;
  const liveNode = await getExportNode(node.id);
  const bytes = await exportNodeAsPNG(liveNode, excludeChildren);
  addWarning("Some images exported as Base64 PNG");
  node.base64 = `data:image/png;base64,${figma.base64Encode(bytes)}`;
  return node.base64;
};

// Figma can stop the plugin before an awaited PNG export settles. The close
// event is the last synchronous opportunity to restore the source layers.
const activeRestores = new Set<() => void>();
export function restoreExportVisibility() {
  for (const restore of activeRestores) restore();
}

export async function exportNodeAsPNG(
  node: SceneNode & ExportMixin,
  excludeChildren: boolean,
) {
  const hidden: SceneNode[] = [];
  const restore = () => {
    for (const child of hidden.splice(0)) {
      if (!child.removed && !child.visible) {
        child.visible = true;
        exportVisibility.set(child.id, true);
      }
    }
    activeRestores.delete(restore);
  };
  if (excludeChildren) activeRestores.add(restore);
  try {
    if (excludeChildren && "children" in node) {
      for (const child of node.children) {
        if (!child.visible) continue;
        child.visible = false;
        exportVisibility.set(child.id, false);
        hidden.push(child);
      }
    }
    return await node.exportAsync({
      format: "PNG",
      colorProfile: "SRGB",
      constraint: { type: "SCALE", value: 1 },
    });
  } finally {
    restore();
  }
}
