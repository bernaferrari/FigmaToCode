import { Message, SettingWillChangeMessage, UIMessage } from "types";

export function readHostMessage(event: MessageEvent) {
  // In Figma Desktop the editor posts from the top window, across a sandbox iframe.
  if (!event.source || (event.source !== parent && event.source !== window.top))
    return;
  return event.data?.pluginMessage as Message | undefined;
}
const postMessage = (message: UIMessage, options?: WindowPostMessageOptions) =>
  parent.postMessage(message, options);

export const postUIMessage = (
  message: Message,
  options?: WindowPostMessageOptions,
) => postMessage({ pluginMessage: message }, options);

export const postUISettingsChangingMessage = <T>(
  key: string,
  value: T,
  settingsRevision: number,
  options?: WindowPostMessageOptions,
) => {
  const message: SettingWillChangeMessage<T> = {
    type: "pluginSettingWillChange",
    key,
    value,
    settingsRevision,
  };
  postUIMessage(message, options);
};
