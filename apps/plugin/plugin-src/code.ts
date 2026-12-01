import { run, postSettingsChanged, postConversionStart } from "backend";
import { nodesToJSON } from "backend/src/altNodes/jsonNodeConversion";
import {
  isExportVisibilityChange,
  restoreExportVisibility,
} from "backend/src/common/images";
import { defaultPluginSettings } from "types/src/defaultSettings";
import type {
  PluginSettings,
  DownloadProjectFormat,
  SettingWillChangeMessage,
} from "types";
import { downloadProject } from "./downloadProject";
import { registerCodegen } from "./codegen";
let userPluginSettings: PluginSettings;

// A helper type guard to ensure the key belongs to the PluginSettings type
function isKeyOfPluginSettings(key: string): key is keyof PluginSettings {
  return Object.prototype.hasOwnProperty.call(defaultPluginSettings, key);
}

const getUserSettings = async () => {
  const possiblePluginSrcSettings =
    (await figma.clientStorage
      .getAsync("userPluginSettings")
      .catch(() => null)) ?? {};

  const updatedPluginSrcSettings = {
    ...defaultPluginSettings,
    ...Object.keys(defaultPluginSettings).reduce((validSettings, key) => {
      if (
        isKeyOfPluginSettings(key) &&
        typeof possiblePluginSrcSettings === "object" &&
        key in possiblePluginSrcSettings &&
        typeof possiblePluginSrcSettings[key] ===
          typeof defaultPluginSettings[key]
      ) {
        validSettings[key] = possiblePluginSrcSettings[key] as any;
      }
      return validSettings;
    }, {} as Partial<PluginSettings>),
  };

  userPluginSettings = updatedPluginSrcSettings as PluginSettings;
  return userPluginSettings;
};

const initSettings = async () => {
  await getUserSettings();
  postSettingsChanged(userPluginSettings);
  safeRun();
};

let isLoading = false;
let isDownloadingProject = false;
let rerunAfterDownload = false;
let revision = 0;

const safeRun = async () => {
  if (!userPluginSettings) return;
  revision++;
  if (isDownloadingProject) {
    rerunAfterDownload = true;
    return;
  }
  if (isLoading) return;
  isLoading = true;
  const loadingIndicator = setTimeout(postConversionStart, 150);
  try {
    let active: number;
    do {
      active = revision;
      try {
        await run({ ...userPluginSettings }, () => active === revision);
      } catch (error) {
        if (active === revision)
          figma.ui.postMessage({ type: "error", error: String(error) });
      }
    } while (active !== revision);
  } finally {
    clearTimeout(loadingIndicator);
    isLoading = false;
  }
};

const standardMode = async () => {
  figma.showUI(__html__, { width: 450, height: 700, themeColors: true });
  let initialized = false;
  const initializeOnce = async () => {
    if (initialized) {
      return;
    }
    initialized = true;
    await initSettings();
  };

  // Listen for selection changes
  figma.on("selectionchange", () => {
    safeRun();
  });

  let watchedPage = figma.currentPage;
  const handleNodeChange = ({ nodeChanges }: NodeChangeEvent) => {
    if (nodeChanges.some((change) => !isExportVisibilityChange(change)))
      void safeRun();
  };
  watchedPage.on("nodechange", handleNodeChange);
  figma.on("currentpagechange", () => {
    if (!watchedPage.removed) watchedPage.off("nodechange", handleNodeChange);
    watchedPage = figma.currentPage;
    watchedPage.on("nodechange", handleNodeChange);
  });
  figma.on("stylechange", () => void safeRun());

  figma.ui.onmessage = async (msg) => {
    if (msg.type === "ui-ready") {
      await initializeOnce();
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
      const { key, value } = msg as SettingWillChangeMessage<unknown>;
      if (
        !userPluginSettings ||
        !isKeyOfPluginSettings(key) ||
        typeof value !== typeof defaultPluginSettings[key]
      )
        return;
      userPluginSettings = { ...userPluginSettings, [key]: value };
      void figma.clientStorage
        .setAsync("userPluginSettings", userPluginSettings)
        .catch((error) => {
          console.warn("Could not save plugin settings", error);
        });
      safeRun();
    } else if (msg.type === "get-selection-json") {
      const nodes = figma.currentPage.selection;
      if (nodes.length === 0) {
        figma.ui.postMessage({
          type: "selection-json",
          data: { message: "No nodes selected" },
        });
        return;
      }
      const result: {
        json?: unknown[];
        conversion?: unknown;
      } = {};

      try {
        result.json = await Promise.all(
          nodes.map(
            async (node) =>
              (
                (await node.exportAsync({
                  format: "JSON_REST_V1",
                })) as any
              ).document,
          ),
        );
      } catch (error) {
        console.error("Error exporting JSON:", error);
      }

      try {
        const newNodes = await nodesToJSON(nodes, userPluginSettings);
        const removeParent = (node: any) => {
          if (node.parent) {
            delete node.parent;
          }
          if (node.children) {
            node.children.forEach(removeParent);
          }
        };
        newNodes.forEach(removeParent);
        result.conversion = newNodes;
      } catch (error) {
        console.error("Error converting selection:", error);
      }

      const nodeJson = result;

      // Send the JSON data back to the UI
      figma.ui.postMessage({
        type: "selection-json",
        data: nodeJson,
      });
    }
  };
};

figma.on("close", restoreExportVisibility);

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
