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
} from "types";
import { postUISettingsChangingMessage, readHostMessage } from "./messaging";
import copy from "copy-to-clipboard";

interface AppState {
  files?: GeneratedFile[];
  code: string;
  selectedFramework: Framework;
  status: ConversionStatus;
  htmlPreview: HTMLPreview;
  settings: PluginSettings | null;
  colors: SolidColorConversion[];
  gradients: LinearGradientConversion[];
  warnings: Warning[];
  isDownloadingProject: boolean;
  projectDownloadError: string | null;
}

const emptyPreview = { size: { width: 0, height: 0 }, content: "" };
export default function App() {
  const [state, setState] = useState<AppState>({
    code: "",
    selectedFramework: "HTML",
    status: { type: "loading" },
    htmlPreview: emptyPreview,
    settings: null,
    colors: [],
    gradients: [],
    warnings: [],
    isDownloadingProject: false,
    projectDownloadError: null,
  });

  const jsonCopy = useRef<((copied: boolean) => void) | null>(null);

  useEffect(() => {
    window.onmessage = async (event: MessageEvent) => {
      const untypedMessage = readHostMessage(event);
      if (!untypedMessage) return;

      switch (untypedMessage.type) {
        case "conversionStart":
          setState((prevState) => ({
            ...prevState,
            code: "",
            status: { type: "loading" },
          }));
          break;

        case "code":
          const conversionMessage = untypedMessage as ConversionMessage;
          setState((prevState) => ({
            ...prevState,
            ...conversionMessage,
            files: conversionMessage.files,
            selectedFramework: conversionMessage.settings.framework,
            status: { type: "complete" },
          }));
          break;

        case "pluginSettingsChanged":
          const settingsMessage = untypedMessage as SettingsChangedMessage;
          setState((prevState) => ({
            ...prevState,
            settings: settingsMessage.settings,
            selectedFramework: settingsMessage.settings.framework,
          }));
          break;

        case "empty":
          // const emptyMessage = untypedMessage as EmptyMessage;
          setState((prevState) => ({
            ...prevState,
            code: "",
            htmlPreview: emptyPreview,
            warnings: [],
            colors: [],
            gradients: [],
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
            htmlPreview: emptyPreview,
            warnings: [],
            status: { type: "error", message: errorMessage.error },
          }));
          break;

        case "selection-json":
          const json = event.data.pluginMessage.data;
          const finishCopy = jsonCopy.current;
          jsonCopy.current = null;
          if (finishCopy) {
            try {
              finishCopy(await copy(JSON.stringify(json, null, 2)));
            } catch {
              finishCopy(false);
            }
          }
          break;

        case "project-zip": {
          const zipMessage = untypedMessage as ProjectZipMessage;
          const blob = new Blob([zipMessage.zip], {
            type: "application/zip",
          });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = zipMessage.fileName;
          document.body.appendChild(link);
          link.click();
          link.remove();
          URL.revokeObjectURL(url);
          setState((prevState) => ({
            ...prevState,
            isDownloadingProject: false,
            projectDownloadError: null,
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
      jsonCopy.current?.(false);
      jsonCopy.current = null;
    };
  }, []);

  useEffect(() => {
    parent.postMessage({ pluginMessage: { type: "ui-ready" } }, "*");
  }, []);

  const handleFrameworkChange = (updatedFramework: Framework) => {
    if (updatedFramework !== state.selectedFramework) {
      setState((prevState) => ({
        ...prevState,
        status:
          prevState.status.type === "empty"
            ? prevState.status
            : { type: "loading" },
        settings: prevState.settings
          ? { ...prevState.settings, framework: updatedFramework }
          : null,
        selectedFramework: updatedFramework,
      }));
      postUISettingsChangingMessage("framework", updatedFramework, {
        targetOrigin: "*",
      });
    }
  };
  const handlePreferencesChange = (
    key: keyof PluginSettings,
    value: PluginSettings[keyof PluginSettings],
  ) => {
    if (!state.settings || state.settings[key] === value) return;
    setState((previous) => ({
      ...previous,
      settings: previous.settings
        ? { ...previous.settings, [key]: value }
        : null,
    }));
    postUISettingsChangingMessage(key, value, { targetOrigin: "*" });
  };
  const handleDownloadProject = (format: DownloadProjectFormat) => {
    if (state.isDownloadingProject) {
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
            jsonCopy.current?.(false);
            jsonCopy.current = resolve;
            parent.postMessage(
              { pluginMessage: { type: "get-selection-json" } },
              "*",
            );
          })
        }
        files={state.status.type === "complete" ? state.files : undefined}
        code={state.code}
        warnings={state.warnings}
        selectedFramework={state.selectedFramework}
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
