import type { NormalizedNode } from "../normalizedNode";
import type { Paint } from "../api_types";
import { getExportNode } from "./exportAsyncProxy";
import type { ImagePlaceholderMode } from "types";
import { projectImageReference } from "./projectAssets";

export const PLACEHOLDER_IMAGE_DOMAIN = "https://placehold.co";

export const getPlaceholderImage = (
  w: number,
  h = -1,
  nodeId?: string,
  mode: ImagePlaceholderMode = "remote",
) => {
  const _w = w.toFixed(0);
  const _h = (h < 0 ? w : h).toFixed(0);

  if (mode !== "remote" && nodeId) {
    return projectImageReference(nodeId, mode.assetPrefix);
  }

  return `${PLACEHOLDER_IMAGE_DOMAIN}/${_w}x${_h}`;
};

type ImageLayer = { fills: readonly Paint[] };
// Figma lists the top paint last. An opaque solid can completely cover a
// photo, whereas a translucent or blended overlay still needs the photo.
export function nodeHasImageFill({ fills }: ImageLayer): boolean {
  for (let i = fills.length - 1; i >= 0; i--) {
    const paint = fills[i];
    if (paint.visible === false || paint.opacity === 0) continue;
    if (paint.type === "IMAGE") return true;
    if (
      paint.type === "SOLID" &&
      (paint.opacity ?? 1) === 1 &&
      (paint.color.a ?? 1) === 1 &&
      (!paint.blendMode || paint.blendMode === "NORMAL")
    )
      return false;
  }
  return false;
}

export const exportNodeAsBase64PNG = async (node: NormalizedNode) => {
  if (node.base64) return node.base64;
  const liveNode = await getExportNode(node.id);
  const bytes = await exportImageFillAsPNG(liveNode);
  node.base64 = `data:image/png;base64,${figma.base64Encode(bytes)}`;
  return node.base64;
};

const scratchImages = new Set<RectangleNode>();

function removeScratchImage(image: RectangleNode) {
  if (!image.removed) image.remove();
  scratchImages.delete(image);
}

export function removeScratchImages() {
  for (const image of scratchImages) removeScratchImage(image);
}

export async function exportImageFillAsPNG(
  node: SceneNode & ExportMixin,
  scale = 1,
) {
  const fills =
    "fills" in node && typeof node.fills !== "symbol"
      ? node.fills.filter((paint) => paint.visible !== false)
      : [];
  if (!fills.some((paint) => paint.type === "IMAGE"))
    throw new Error(`Layer ${node.name} has no visible image fill.`);

  // Export the local paint box. Geometry, strokes, effects and children belong
  // to the generated layer and must stay out of the raster asset.
  const image = figma.createRectangle();
  scratchImages.add(image);
  try {
    const bounds = figma.viewport.bounds;
    image.x = bounds.x - node.width - 64;
    image.y = bounds.y - node.height - 64;
    image.resizeWithoutConstraints(
      Math.max(0.01, node.width),
      Math.max(0.01, node.height),
    );
    await image.setFillsAsync(fills);
    return await image.exportAsync({
      format: "PNG",
      colorProfile: "SRGB",
      constraint: { type: "SCALE", value: scale },
    });
  } finally {
    removeScratchImage(image);
  }
}

/** A preview should be useful without adding full-size assets to the UI message. */
export function createPreviewImageLoader(isCurrent: () => boolean) {
  const maxDimension = 640;
  const maxImages = 24;
  let remaining = 1_500_000;
  let scheduled = 0;
  let pending = Promise.resolve();
  return (node: NormalizedNode): Promise<string | undefined> => {
    if (!isCurrent() || scheduled >= maxImages)
      return Promise.resolve(undefined);
    scheduled++;
    const thumbnail = pending.then(async () => {
      if (!isCurrent() || remaining <= 0) return;
      try {
        const liveNode = await getExportNode(node.id);
        if (!isCurrent()) return;
        const scale = Math.min(
          1,
          maxDimension / Math.max(liveNode.width, liveNode.height),
        );
        const bytes = await exportImageFillAsPNG(liveNode, scale);
        if (!isCurrent() || bytes.length > remaining) return;
        remaining -= bytes.length;
        return `data:image/png;base64,${figma.base64Encode(bytes)}`;
      } catch {
        return;
      }
    });
    pending = thumbnail.then(() => {});
    return thumbnail;
  };
}
