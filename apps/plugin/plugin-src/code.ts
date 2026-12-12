import {
  run,
  postSettingsChanged,
  postConversionStart,
  postEmptyMessage,
  postError,
} from "backend";
import { nodesToJSON } from "backend/src/altNodes/jsonNodeConversion";
import {
  assertSelectionSize,
  maxSelectionLayers,
  selectionLayerCount,
} from "backend/src/common/selectionSize";
import { removeScratchImages } from "backend/src/common/images";
import type {
  PluginSettings,
  DownloadProjectFormat,
  SettingWillChangeMessage,
} from "types";
import { downloadProject } from "./downloadProject";
import { registerCodegen } from "./codegen";
import { readPluginSettings, updatePluginSetting } from "./settings";
let userPluginSettings: PluginSettings;

const getUserSettings = async () => {
  const saved: unknown = await figma.clientStorage
    .getAsync("userPluginSettings")
    .catch(() => null);
  userPluginSettings = readPluginSettings(saved);
  return userPluginSettings;
};

let isLoading = false;
let isDownloadingProject = false;
let rerunAfterDownload = false;
let revision = 0;
let settingsRevision = 0;
let settingsWrite = Promise.resolve();

const safeRun = async () => {
  if (!userPluginSettings) return;
  revision++;
  // Invalidate copy/download actions even while an earlier Figma export or
  // project archive is still running. An empty selection needs no export.
  if (!figma.currentPage.selection.length) {
    rerunAfterDownload = false;
    postEmptyMessage(settingsRevision);
    return;
  }
  postConversionStart(settingsRevision);
  if (isDownloadingProject) {
    rerunAfterDownload = true;
    return;
  }
  if (isLoading) return;
  isLoading = true;
  try {
    let active: number;
    do {
      active = revision;
      try {
        await run(
          userPluginSettings,
          settingsRevision,
          () => active === revision,
        );
      } catch (error) {
        if (active === revision)
          postError(
            error instanceof Error ? error.message : String(error),
            settingsRevision,
          );
      }
    } while (active !== revision && figma.currentPage.selection.length > 0);
  } finally {
    isLoading = false;
  }
};

const standardMode = async () => {
  figma.showUI(__html__, { width: 450, height: 700, themeColors: true });
  let loadingSettings = false;
  const initializeUI = async () => {
    if (loadingSettings) return;
    if (!userPluginSettings) {
      loadingSettings = true;
      try {
        await getUserSettings();
      } finally {
        loadingSettings = false;
      }
    }
    // The iframe can reload while the controller and pending storage writes
    // survive. Resume the current session instead of replaying stored settings.
    postSettingsChanged(userPluginSettings, settingsRevision);
    updateSelection();
  };

  // Listen for selection changes
  let watchedPage = figma.currentPage;
  let affectedIds: Set<string> | undefined;
  const updateSelection = () => {
    const ids = new Set<string>();
    const selection = watchedPage.selection;
    const count = selectionLayerCount(selection, (node) => ids.add(node.id));
    if (count > maxSelectionLayers) {
      affectedIds = undefined;
      void safeRun();
      return;
    }
    for (const root of selection) {
      for (
        let node = root.parent;
        node && node.type !== "PAGE";
        node = node.parent
      )
        ids.add(node.id);
    }
    affectedIds = ids;
    void safeRun();
  };
  figma.on("selectionchange", updateSelection);
  const handleNodeChange = ({ nodeChanges }: NodeChangeEvent) => {
    if (!affectedIds) {
      // An unindexed subtree can become small enough after deletion or reparenting.
      if (
        nodeChanges.some(
          (change) =>
            change.type === "DELETE" ||
            (change.type === "PROPERTY_CHANGE" &&
              change.properties.includes("parent")),
        )
      )
        updateSelection();
      return;
    }
    const ids = affectedIds;
    const selected = new Set(watchedPage.selection.map((node) => node.id));
    const affectsSelection = (change: NodeChange) => {
      if (ids.has(change.id)) return true;
      if (change.node.removed) return false;
      for (
        let node: BaseNode | null = change.node;
        node && node.type !== "PAGE";
        node = node.parent
      ) {
        if (selected.has(node.id)) return true;
      }
      return false;
    };
    if (selected.size > 0 && nodeChanges.some(affectsSelection))
      updateSelection();
  };
  watchedPage.on("nodechange", handleNodeChange);
  figma.on("currentpagechange", () => {
    if (!watchedPage.removed) watchedPage.off("nodechange", handleNodeChange);
    watchedPage = figma.currentPage;
    watchedPage.on("nodechange", handleNodeChange);
    updateSelection();
  });
  figma.on("stylechange", () => void safeRun());

  figma.ui.onmessage = async (msg) => {
    if (msg.type === "ui-ready") {
      await initializeUI();
    } else if (msg.type === "download-project") {
      if (isLoading) {
        figma.ui.postMessage({
          type: "project-download-error",
          error: "Please wait for the current conversion to finish.",
        });
        return;
      }

      if (isDownloadingProject) {
        figma.ui.postMessage({
          type: "project-download-error",
          error: "A project download is already in progress.",
        });
        return;
      }

      isDownloadingProject = true;
      try {
        await downloadProject(msg.format as DownloadProjectFormat, {
          ...userPluginSettings,
        });
      } catch (error) {
        console.error("Download project failed:", error);
        figma.ui.postMessage({
          type: "project-download-error",
          error: `Failed to create project: ${
            error instanceof Error ? error.message : "Unknown error occurred"
          }`,
        });
      } finally {
        isDownloadingProject = false;
        if (rerunAfterDownload) {
          rerunAfterDownload = false;
          void safeRun();
        }
      }
    } else if (msg.type === "pluginSettingWillChange") {
      const {
        key,
        value,
        settingsRevision: incomingRevision,
      } = msg as SettingWillChangeMessage<unknown>;
      if (!userPluginSettings || typeof key !== "string") return;
      if (Number.isSafeInteger(incomingRevision)) {
        if (incomingRevision <= settingsRevision) return;
        settingsRevision = incomingRevision;
      }
      const next = updatePluginSetting(userPluginSettings, key, value);
      if (next !== userPluginSettings) {
        userPluginSettings = next;
        settingsWrite = settingsWrite
          .then(() => figma.clientStorage.setAsync("userPluginSettings", next))
          .catch((error) => {
            console.warn("Could not save plugin settings", error);
          });
      } else if (!Number.isSafeInteger(incomingRevision)) return;
      safeRun();
    } else if (msg.type === "get-selection-json") {
      const { requestId } = msg;
      if (!Number.isSafeInteger(requestId)) return;
      const requestedRevision = revision;
      const isCurrent = () => requestedRevision === revision;
      const reply = (data?: unknown) =>
        figma.ui.postMessage({
          type: "selection-json",
          requestId,
          data: isCurrent() ? data : undefined,
        });
      const nodes = figma.currentPage.selection;
      const settings = userPluginSettings;
      if (nodes.length === 0) {
        reply();
        return;
      }
      const result: {
        json?: unknown[];
        conversion?: unknown;
      } = {};

      try {
        assertSelectionSize(nodes);
      } catch {
        reply();
        return;
      }

      let restExports: object[];
      try {
        restExports = await Promise.all(
          nodes.map((node) => node.exportAsync({ format: "JSON_REST_V1" })),
        );
        result.json = restExports.map((data) =>
          "document" in data ? data.document : null,
        );
      } catch (error) {
        console.error("Error exporting JSON:", error);
        reply();
        return;
      }
      try {
        const newNodes = await nodesToJSON(
          nodes,
          settings,
          isCurrent,
          restExports,
        );
        result.conversion = JSON.parse(
          JSON.stringify(newNodes, (key, value) =>
            key === "parent" ? undefined : value,
          ),
        );
      } catch (error) {
        console.error("Error converting selection:", error);
      }

      reply(result);
    }
  };
};

figma.on("close", removeScratchImages);

switch (figma.mode) {
  case "default":
  case "inspect":
    standardMode();
    break;
  case "codegen":
    void getUserSettings().then(registerCodegen);
    break;
  default:
    break;
}
