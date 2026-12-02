import {
  retrieveGenericLinearGradients,
  retrieveGenericSolidUIColors,
} from "./common/retrieveUI/retrieveColors";
import {
  addWarning,
  clearWarnings,
  warnings,
} from "./common/commonConversionWarnings";
import {
  postConversionComplete,
  postEmptyMessage,
  postError,
} from "./messaging";
import { PluginSettings } from "types";
import { renderSelection } from "./common/retrieveUI/convertToCode";
import { generateHTMLPreview } from "./html/htmlMain";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";

export const run = async (settings: PluginSettings, isCurrent = () => true) => {
  clearWarnings();

  const selection = figma.currentPage.selection;

  if (selection.length === 0) {
    postEmptyMessage();
    return;
  }

  const MAX_NODE_COUNT_PREVIEW = 1200;
  const MAX_NODE_COUNT_HARD = 4000;
  const countNodes = (nodes: ReadonlyArray<SceneNode>) => {
    let count = 0;
    const stack = [...nodes];
    while (stack.length > 0) {
      const node = stack.pop()!;
      count += 1;
      if ("children" in node && Array.isArray(node.children)) {
        for (const child of node.children) {
          stack.push(child);
        }
      }
    }
    return count;
  };

  const nodeCount = countNodes(selection);
  if (nodeCount > MAX_NODE_COUNT_HARD) {
    postError(
      `Selection too large (${nodeCount} nodes). Please select a smaller frame.`,
    );
    return;
  }
  const skipHeavyUI = nodeCount > MAX_NODE_COUNT_PREVIEW;
  if (skipHeavyUI) {
    addWarning(
      `Large selection (${nodeCount} nodes). HTML preview and colors are disabled to avoid memory issues.`,
    );
  }

  const convertedSelection = await nodesToJSON(selection, settings);
  if (!isCurrent()) return;
  if (convertedSelection.length === 0) {
    postError("The selection contains no exportable layers.");
    return;
  }

  const { code, files } = await renderSelection(convertedSelection, settings);
  if (!isCurrent()) return;

  let htmlPreview = { size: { width: 0, height: 0 }, content: "" };
  let colors: Awaited<ReturnType<typeof retrieveGenericSolidUIColors>> = [];
  let gradients: Awaited<ReturnType<typeof retrieveGenericLinearGradients>> =
    [];

  if (!skipHeavyUI) {
    htmlPreview = await generateHTMLPreview(convertedSelection, settings);
    if (!isCurrent()) return;
    colors = await retrieveGenericSolidUIColors(settings);
    gradients = await retrieveGenericLinearGradients(settings);
  }
  if (!isCurrent()) return;
  postConversionComplete({
    code,
    files,
    htmlPreview,
    colors,
    gradients,
    settings,
    warnings: [...warnings],
  });
};
