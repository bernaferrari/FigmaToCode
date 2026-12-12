import {
  ConversionMessage,
  ConversionStartMessage,
  EmptyMessage,
  ErrorMessage,
  PluginSettings,
  SettingsChangedMessage,
} from "types";

const safePostMessage = (message: unknown) => {
  try {
    figma.ui.postMessage(message);
  } catch (error) {
    // Avoid crashing in codegen/no-UI environments.
    console.warn("[backend] postMessage failed (no UI?)", error);
  }
};

export const postBackendMessage = safePostMessage;

export const postEmptyMessage = (settingsRevision: number) =>
  postBackendMessage({
    type: "empty",
    settingsRevision,
  } satisfies EmptyMessage);

export const postConversionStart = (settingsRevision: number) =>
  postBackendMessage({
    type: "conversionStart",
    settingsRevision,
  } satisfies ConversionStartMessage);

export const postConversionComplete = (
  conversionData: ConversionMessage | Omit<ConversionMessage, "type">,
) => postBackendMessage({ ...conversionData, type: "code" });

export const postError = (error: string, settingsRevision: number) =>
  postBackendMessage({
    type: "error",
    error,
    settingsRevision,
  } satisfies ErrorMessage);

export const postSettingsChanged = (
  settings: PluginSettings,
  settingsRevision = 0,
) =>
  postBackendMessage({
    type: "pluginSettingsChanged",
    settings,
    settingsRevision,
  } satisfies SettingsChangedMessage);
