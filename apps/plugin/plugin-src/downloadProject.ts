import type { DownloadProjectFormat, PluginSettings } from "types";
import {
  convertToCode,
  extractProjectImageNodeIds,
  generateProjectZip,
  renderSelection,
  newProjectAssetPrefix,
  replaceProjectImagePlaceholders,
} from "backend";
import { nodesToJSON } from "backend/src/altNodes/jsonNodeConversion";
import { exportImageFillAsPNG } from "backend/src/common/images";
import { responsiveSelection } from "backend/src/common/responsiveSelection";
type ExportedProjectImage = {
  name: string;
  bytes: Uint8Array;
  nodeId: string;
};

const allowedFormatsByFramework: Record<
  PluginSettings["framework"],
  DownloadProjectFormat[]
> = {
  Compose: ["compose"],
  Flutter: ["flutter"],
  HTML: ["html", "nextjs", "vite", "svelte", "styled-components"],
  SwiftUI: ["swiftui"],
  Tailwind: ["html", "nextjs", "vite", "twig"],
};

const toKebab = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

const getRootSelectionName = (selection: readonly SceneNode[]) => {
  if (selection.length === 0) {
    return "figma-export";
  }

  if (selection.length === 1) {
    return toKebab(selection[0].name) || "figma-export";
  }

  return (
    toKebab(selection[0].parent?.name ?? "figma-selection") || "figma-selection"
  );
};

const createImageName = (nodeId: string, nodeName: string) => {
  const cleanName = toKebab(nodeName);
  const suffix = nodeId.replace(/[^a-z0-9]+/gi, "-").replace(/(^-|-$)/g, "");
  return `${cleanName || "image"}-${suffix}.png`;
};

const isImageNode = (node: SceneNode): boolean => {
  if ("fills" in node) {
    const fills = node.fills;
    if (fills && fills !== figma.mixed && Array.isArray(fills)) {
      return fills.some((fill) => fill.type === "IMAGE");
    }
  }

  return false;
};

const exportProjectImages = async (
  selection: readonly SceneNode[],
  requiredNodeIds: ReadonlySet<string>,
): Promise<ExportedProjectImage[]> => {
  const images: ExportedProjectImage[] = [];
  const missingNodeIds = new Set(requiredNodeIds);

  let rawAssetBytes = 0;
  const visit = async (node: SceneNode) => {
    if (!missingNodeIds.size || node.visible === false) {
      return;
    }

    if (missingNodeIds.has(node.id)) {
      if (!isImageNode(node) || !("exportAsync" in node)) {
        throw new Error(
          `Node ${node.name || node.id} cannot be exported as an image.`,
        );
      }

      const bytes = await exportImageFillAsPNG(node);
      rawAssetBytes += bytes.byteLength;
      if (rawAssetBytes > 25 * 1024 * 1024) {
        throw new Error(
          `Images are too large (${Math.round(rawAssetBytes / 1024 / 1024)}MB). Try selecting fewer images or smaller components.`,
        );
      }
      images.push({
        bytes,
        name: createImageName(node.id, node.name),
        nodeId: node.id,
      });
      missingNodeIds.delete(node.id);
    }

    if ("children" in node) {
      for (const child of node.children) {
        await visit(child);
      }
    }
  };

  for (const node of selection) {
    await visit(node);
  }

  if (missingNodeIds.size > 0) {
    throw new Error(
      `Could not find ${missingNodeIds.size} image layer${
        missingNodeIds.size === 1 ? "" : "s"
      } in the selected content.`,
    );
  }

  return images;
};

const generateDownloadCode = async (
  nodes: readonly SceneNode[],
  format: DownloadProjectFormat,
  pluginSettings: PluginSettings,
  assetPrefix: string,
) => {
  const convertedSelection = await nodesToJSON(nodes, pluginSettings);

  if (convertedSelection.length === 0) {
    throw new Error("The selection contains no exportable layers.");
  }
  const webMode = format === "nextjs" || format === "vite" ? "jsx" : "html";
  const settings: PluginSettings = {
    ...pluginSettings,
    embedImages: false,
    imagePlaceholderMode: { assetPrefix },
    flutterGenerationMode: "fullApp",
    composeGenerationMode: "screen",
    swiftUIGenerationMode: "preview",
    tailwindGenerationMode: format === "twig" ? "twig" : webMode,
    htmlGenerationMode:
      format === "svelte" || format === "styled-components" ? format : webMode,
  };
  const { code, project } = await renderSelection(convertedSelection, settings);
  if (!code.trim()) {
    throw new Error("The selected layers produced no code for this format.");
  }
  const offlineHtml =
    (format === "html" || format === "twig") &&
    settings.framework === "Tailwind"
      ? await convertToCode(convertedSelection, {
          ...settings,
          framework: "HTML",
        })
      : undefined;
  return {
    code,
    project,
    offlineHtml,
    responsiveName: responsiveSelection(convertedSelection)?.name,
  };
};

export const downloadProject = async (
  format: DownloadProjectFormat,
  pluginSettings: PluginSettings,
) => {
  if (
    !Object.values(allowedFormatsByFramework).some((formats) =>
      formats.includes(format),
    )
  ) {
    throw new Error(`Invalid download format: ${format}.`);
  }

  if (!allowedFormatsByFramework[pluginSettings.framework].includes(format)) {
    throw new Error(
      `${format} export is not available for ${pluginSettings.framework}.`,
    );
  }

  const selection = [...figma.currentPage.selection];
  if (selection.length === 0) {
    throw new Error("Please select at least one layer to export.");
  }

  const assetPrefix = newProjectAssetPrefix();
  const {
    code: rawCode,
    offlineHtml,
    responsiveName,
    project,
  } = await generateDownloadCode(
    selection,
    format,
    pluginSettings,
    assetPrefix,
  );
  const requiredImageNodeIds = extractProjectImageNodeIds(rawCode, assetPrefix);
  if (offlineHtml) {
    for (const nodeId of extractProjectImageNodeIds(offlineHtml, assetPrefix)) {
      requiredImageNodeIds.add(nodeId);
    }
  }
  const images = await exportProjectImages(selection, requiredImageNodeIds);
  const code = replaceProjectImagePlaceholders(
    rawCode,
    images,
    format,
    assetPrefix,
  );
  const rootName =
    (responsiveName && toKebab(responsiveName)) ||
    getRootSelectionName(selection);
  const zipData = generateProjectZip(
    code,
    pluginSettings.framework,
    images,
    format,
    rootName,
    {
      ...pluginSettings,
      offlineHtml:
        offlineHtml &&
        replaceProjectImagePlaceholders(
          offlineHtml,
          images,
          format,
          assetPrefix,
        ),
    },
    project,
  );

  const maxMessageSizeBytes = 10 * 1024 * 1024;
  if (zipData.byteLength > maxMessageSizeBytes) {
    throw new Error(
      `Project too large (${Math.round(zipData.byteLength / 1024 / 1024)}MB). Try selecting fewer images or smaller components.`,
    );
  }

  const zip = zipData.buffer.slice(
    zipData.byteOffset,
    zipData.byteOffset + zipData.byteLength,
  );

  figma.ui.postMessage({
    type: "project-zip",
    zip,
    format,
    fileName: `${rootName}-${format}.zip`,
  });
};
