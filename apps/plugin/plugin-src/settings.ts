import { isTailwindSpacing } from "types/src/tailwindSpacing";
import type { PluginSettings } from "types";
import { defaultPluginSettings } from "types/src/defaultSettings";

type SavedSettings = Omit<PluginSettings, "imagePlaceholderMode">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isString = (value: unknown): value is string => typeof value === "string";
const isBoolean = (value: unknown): value is boolean =>
  typeof value === "boolean";

function oneOf<const T extends string>(...options: T[]) {
  return (value: unknown): value is T =>
    options.some((option) => option === value);
}

function between(min: number, max: number) {
  return (value: unknown): value is number =>
    typeof value === "number" && value >= min && value <= max;
}

function isFontConfig(value: unknown): value is Record<string, string[]> {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (fonts) => Array.isArray(fonts) && fonts.every(isString),
    )
  );
}

const validators = {
  framework: oneOf("HTML", "Tailwind", "Flutter", "SwiftUI", "Compose"),
  htmlGenerationMode: oneOf("html", "jsx", "svelte", "styled-components"),
  tailwindGenerationMode: oneOf("html", "jsx", "twig"),
  flutterGenerationMode: oneOf("snippet", "stateless", "fullApp"),
  swiftUIGenerationMode: oneOf("snippet", "struct", "preview"),
  composeGenerationMode: oneOf("snippet", "composable", "screen"),
  showLayerNames: isBoolean,
  embedImages: isBoolean,
  embedVectors: isBoolean,
  useColorVariables: isBoolean,
  useTailwind4: isBoolean,
  roundTailwindValues: isBoolean,
  roundTailwindColors: isBoolean,
  customTailwindPrefix: isString,
  baseFontFamily: isString,
  fontFamilyCustomConfig: isFontConfig,
  baseFontSize: between(1, 100),
  tailwindSpacing: isTailwindSpacing,
  thresholdPercent: between(0, 50),
} satisfies {
  [K in keyof SavedSettings]-?: (value: unknown) => value is SavedSettings[K];
};

function isSettingKey(key: string): key is keyof typeof validators {
  return Object.prototype.hasOwnProperty.call(validators, key);
}

export function updatePluginSetting(
  settings: PluginSettings,
  key: string,
  value: unknown,
) {
  if (
    !isSettingKey(key) ||
    !validators[key](value) ||
    Object.is(settings[key], value)
  )
    return settings;
  return { ...settings, [key]: value };
}

export function readPluginSettings(input: unknown): PluginSettings {
  return isRecord(input)
    ? Object.entries(input).reduce(
        (settings, [key, value]) => updatePluginSetting(settings, key, value),
        { ...defaultPluginSettings },
      )
    : { ...defaultPluginSettings };
}
