import { useEffect, useRef, useState } from "react";
import { PluginUI, type ConversionStatus } from "plugin-ui";
import {
  Framework,
  GeneratedFile,
  PluginSettings,
  ConversionMessage,
  HTMLPreview,
  LinearGradientConversion,
  SolidColorConversion,
  ErrorMessage,
  SettingsChangedMessage,
  Warning,
  DownloadProjectFormat,
  ProjectDownloadErrorMessage,
  ProjectZipMessage,
  SelectionJsonMessage,
} from "types";
import { postUISettingsChangingMessage, readHostMessage } from "./messaging";
import copy from "copy-to-clipboard";
import { updatePluginSetting } from "../plugin-src/settings";

interface AppState {
  files?: GeneratedFile[];
  code: string;
  status: ConversionStatus;
  htmlPreview: HTMLPreview;
  settings: PluginSettings | null;
  outputSettings?: PluginSettings;
  colors: SolidColorConversion[];
  gradients: LinearGradientConversion[];
  warnings: Warning[];
  isDownloadingProject: boolean;
  projectDownloadError: string | null;
}

function saveProject({ zip, fileName }: ProjectZipMessage) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  try {
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    // Give the browser time to start consuming the URL after the click.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

const emptyPreview = { size: { width: 0, height: 0 }, content: "" };
export default function App() {
  const [state, setState] = useState<AppState>({
    code: "",
    status: { type: "loading" },
    htmlPreview: emptyPreview,
    settings: null,
    colors: [],
    gradients: [],
    warnings: [],
    isDownloadingProject: false,
    projectDownloadError: null,
  });

  const preferences = useRef<{
    settings: PluginSettings;
    revision: number;
  } | null>(null);
  const nextJsonCopy = useRef(0);
  const jsonCopy = useRef<{
    id: number;
    finish: (copied: boolean) => void;
  } | null>(null);

  useEffect(() => {
    window.onmessage = async (event: MessageEvent) => {
      const untypedMessage = readHostMessage(event);
      if (!untypedMessage) return;
      if (
        untypedMessage.type !== "pluginSettingsChanged" &&
        "settingsRevision" in untypedMessage &&
        untypedMessage.settingsRevision !== (preferences.current?.revision ?? 0)
      )
        return;

      switch (untypedMessage.type) {
        case "conversionStart":
          setState((prevState) => ({
            ...prevState,
            status: { type: "loading" },
          }));
          break;

        case "code":
          const conversionMessage = untypedMessage as ConversionMessage;
          setState((prevState) => ({
            ...prevState,
            code: conversionMessage.code,
            files: conversionMessage.files,
            outputSettings: conversionMessage.settings,
            htmlPreview: conversionMessage.htmlPreview,
            colors: conversionMessage.colors,
            gradients: conversionMessage.gradients,
            warnings: conversionMessage.warnings,
            projectDownloadError: null,
            status: { type: "complete" },
          }));
          break;

        case "pluginSettingsChanged":
          if (preferences.current) break;
          const settingsMessage = untypedMessage as SettingsChangedMessage;
          preferences.current = {
            settings: settingsMessage.settings,
            revision: settingsMessage.settingsRevision,
          };
          setState((prevState) => ({
            ...prevState,
            settings: settingsMessage.settings,
          }));
          break;

        case "empty":
          setState((prevState) => ({
            ...prevState,
            code: "",
            files: undefined,
            outputSettings: undefined,
            htmlPreview: emptyPreview,
            warnings: [],
            colors: [],
            gradients: [],
            projectDownloadError: null,
            status: { type: "empty" },
          }));
          break;

        case "error":
          const errorMessage = untypedMessage as ErrorMessage;

          setState((prevState) => ({
            ...prevState,
            colors: [],
            gradients: [],
            code: "",
            files: undefined,
            outputSettings: undefined,
            htmlPreview: emptyPreview,
            warnings: [],
            projectDownloadError: null,
            status: { type: "error", message: errorMessage.error },
          }));
          break;

        case "selection-json": {
          const message = untypedMessage as SelectionJsonMessage;
          const request = jsonCopy.current;
          if (request && request.id === message.requestId) {
            try {
              request.finish(
                message.data !== undefined &&
                  (await copy(JSON.stringify(message.data, null, 2))),
              );
            } catch {
              request.finish(false);
            }
          }
          break;
        }

        case "project-zip": {
          let projectDownloadError = null;
          try {
            saveProject(untypedMessage as ProjectZipMessage);
          } catch {
            projectDownloadError =
              "Could not start the download. Please try again.";
          }
          setState((prevState) => ({
            ...prevState,
            isDownloadingProject: false,
            projectDownloadError,
          }));
          break;
        }

        case "project-download-error": {
          const downloadError = untypedMessage as ProjectDownloadErrorMessage;
          setState((prevState) => ({
            ...prevState,
            isDownloadingProject: false,
            projectDownloadError: downloadError.error,
          }));
          break;
        }

        default:
          break;
      }
    };

    return () => {
      window.onmessage = null;
      jsonCopy.current?.finish(false);
    };
  }, []);

  useEffect(() => {
    parent.postMessage({ pluginMessage: { type: "ui-ready" } }, "*");
  }, []);

  const handleFrameworkChange = (updatedFramework: Framework) => {
    // Leaving About cancels any pending debug copy, even when returning to
    // the same framework. A late reply must not overwrite a newer code copy.
    jsonCopy.current?.finish(false);
    handlePreferencesChange("framework", updatedFramework);
  };
  const handlePreferencesChange = (
    key: keyof PluginSettings,
    value: PluginSettings[keyof PluginSettings],
  ) => {
    const current = preferences.current;
    if (!current) return;
    const settings = updatePluginSetting(current.settings, key, value);
    if (settings === current.settings) return;
    const revision = current.revision + 1;
    preferences.current = { settings, revision };
    setState((previous) => ({
      ...previous,
      settings,
      status:
        previous.status.type === "empty"
          ? previous.status
          : { type: "loading" },
    }));
    postUISettingsChangingMessage(key, value, revision, { targetOrigin: "*" });
  };
  const handleDownloadProject = (format: DownloadProjectFormat) => {
    if (state.isDownloadingProject || state.status.type !== "complete") {
      return;
    }

    setState((prevState) => ({
      ...prevState,
      isDownloadingProject: true,
      projectDownloadError: null,
    }));
    parent.postMessage(
      { pluginMessage: { type: "download-project", format } },
      "*",
    );
  };

  return (
    <div className="h-full bg-background text-foreground">
      <PluginUI
        status={state.status}
        onCopySelectionJson={() =>
          new Promise<boolean>((resolve) => {
            jsonCopy.current?.finish(false);
            const id = ++nextJsonCopy.current;
            const finish = (copied: boolean) => {
              clearTimeout(timeout);
              if (jsonCopy.current?.id === id) jsonCopy.current = null;
              resolve(copied);
            };
            const timeout = setTimeout(() => finish(false), 30_000);
            jsonCopy.current = { id, finish };
            parent.postMessage(
              { pluginMessage: { type: "get-selection-json", requestId: id } },
              "*",
            );
          })
        }
        files={state.files}
        code={state.code}
        outputSettings={state.outputSettings}
        warnings={state.warnings}
        selectedFramework={state.settings?.framework ?? "HTML"}
        setSelectedFramework={handleFrameworkChange}
        onPreferenceChanged={handlePreferencesChange}
        htmlPreview={state.htmlPreview}
        settings={state.settings}
        colors={state.colors}
        gradients={state.gradients}
        onDownloadProject={handleDownloadProject}
        isDownloadingProject={state.isDownloadingProject}
        projectDownloadError={state.projectDownloadError}
      />
    </div>
  );
}
