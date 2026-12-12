import {
  retrieveGenericLinearGradients,
  retrieveGenericSolidUIColors,
} from "./common/retrieveUI/retrieveColors";
import {
  postConversionComplete,
  postEmptyMessage,
  postError,
} from "./messaging";
import { PluginSettings } from "types";
import { renderSelection } from "./common/retrieveUI/convertToCode";
import { generateHTMLPreview } from "./html/htmlMain";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { createPreviewImageLoader } from "./common/images";
import { selectionLayerCount } from "./common/selectionSize";

export const run = async (
  settings: PluginSettings,
  settingsRevision: number,
  isCurrent: () => boolean,
) => {
  const selection = figma.currentPage.selection;

  if (selection.length === 0) {
    postEmptyMessage(settingsRevision);
    return;
  }

  const MAX_NODE_COUNT_PREVIEW = 1200;
  const nodeCount = selectionLayerCount(selection);
  const skipHeavyUI = nodeCount > MAX_NODE_COUNT_PREVIEW;
  const convertedSelection = await nodesToJSON(selection, settings, isCurrent);
  if (!isCurrent()) return;

  if (convertedSelection.length === 0) {
    postError("The selection contains no exportable layers.", settingsRevision);
    return;
  }

  const { code, files, diagnostics } = await renderSelection(
    convertedSelection,
    settings,
  );
  if (!isCurrent()) return;

  let htmlPreview = { size: { width: 0, height: 0 }, content: "" };
  let colors: Awaited<ReturnType<typeof retrieveGenericSolidUIColors>> = [];
  let gradients: Awaited<ReturnType<typeof retrieveGenericLinearGradients>> =
    [];

  if (!skipHeavyUI) {
    const [preview, palette, gradientPalette] = await Promise.allSettled([
      generateHTMLPreview(
        convertedSelection,
        settings,
        (message) => diagnostics.push(message),
        createPreviewImageLoader(isCurrent),
      ),
      retrieveGenericSolidUIColors(settings),
      retrieveGenericLinearGradients(settings),
    ]);
    if (!isCurrent()) return;
    if (preview.status === "fulfilled") htmlPreview = preview.value;
    else
      diagnostics.push(
        "The design preview could not be rendered. The generated code is available.",
      );
    if (palette.status === "fulfilled") colors = palette.value;
    if (gradientPalette.status === "fulfilled")
      gradients = gradientPalette.value;
    if (palette.status === "rejected" || gradientPalette.status === "rejected")
      diagnostics.push("Some colors could not be read from the selection.");
  } else {
    diagnostics.push(
      `Large selection (${nodeCount} nodes). HTML preview and colors are disabled to avoid memory issues.`,
    );
  }
  if (!isCurrent()) return;
  postConversionComplete({
    code,
    files,
    htmlPreview,
    colors,
    gradients,
    settings,
    settingsRevision,
    warnings: [...new Set(diagnostics)],
  });
};
