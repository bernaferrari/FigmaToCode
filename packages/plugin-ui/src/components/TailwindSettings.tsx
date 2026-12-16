import { PluginSettings } from "types";
import { prefixUtilities } from "types/src/tailwindPrefix";
import {
  defaultTailwindSpacing,
  isTailwindSpacing,
  tailwindSpacingPixels,
} from "types/src/tailwindSpacing";
import FrameworkTabs from "./FrameworkTabs";
import FormField from "./CustomPrefixInput";

interface TailwindSettingsProps {
  settings: PluginSettings | null;
  onPreferenceChanged: (
    key: keyof PluginSettings,
    value: PluginSettings[keyof PluginSettings],
  ) => void;
}

export const TailwindSettings: React.FC<TailwindSettingsProps> = ({
  settings,
  onPreferenceChanged,
}) => {
  if (!settings) return null;

  const handleCustomPrefixChange = (newValue: string) => {
    onPreferenceChanged("customTailwindPrefix", newValue);
  };
  const handleBaseFontSizeChange = (value: number) => {
    onPreferenceChanged("baseFontSize", value);
  };
  const handleThresholdPercentChange = (value: number) => {
    onPreferenceChanged("thresholdPercent", value);
  };
  const handleBaseFontFamilyChange = (newValue: string) => {
    onPreferenceChanged("baseFontFamily", newValue);
  };
  const handleFontFamilyCustomConfigChange = (newValue: string) => {
    try {
      // Check if the string is empty, use default empty object
      if (!newValue.trim()) {
        onPreferenceChanged("fontFamilyCustomConfig", {});
        return;
      }

      // parse the JSON
      const config = JSON.parse(newValue);

      onPreferenceChanged("fontFamilyCustomConfig", config);
    } catch (error) {
      // Handle parsing errors
      console.error("Invalid JSON configuration:", error);
    }
  };

  return (
    <details className="border-t border-border">
      <summary className="cursor-pointer py-2 text-xs font-medium">
        Advanced Tailwind settings
      </summary>
      <div className="space-y-4 pt-2">
        <FrameworkTabs
          label="Version"
          options={[
            { label: "v3", value: "3" },
            { label: "v4", value: "4" },
          ]}
          selectedValue={settings.useTailwind4 === false ? "3" : "4"}
          onChange={(value) =>
            onPreferenceChanged("useTailwind4", value === "4")
          }
        />
        {/* Class name prefix setting */}
        <div className="mb-3">
          <FormField
            label="Custom Class Prefix"
            initialValue={settings.customTailwindPrefix || ""}
            onValueChange={(d) => {
              handleCustomPrefixChange(d as any);
            }}
            placeholder={settings.useTailwind4 ? "e.g., tw" : "e.g., tw-"}
            isValidText={(value) =>
              settings.useTailwind4
                ? /^([a-z]+[-:]?)?$/.test(value)
                : !/[^a-zA-Z0-9_-]/.test(value)
            }
            disallowedMessage={
              settings.useTailwind4
                ? "Use lowercase letters for a Tailwind 4 prefix."
                : "Use letters, digits, dashes, or underscores."
            }
            previewTransform={(value, example) => (
              <code>
                {prefixUtilities(example, {
                  ...settings,
                  customTailwindPrefix: value,
                })}
              </code>
            )}
            helpText="Add a prefix to all generated Tailwind classes. Useful for avoiding conflicts with existing CSS. Default is empty."
            type="text"
            showPreview={true}
          />
          <p className="text-xs text-muted-foreground mt-1">
            {settings.useTailwind4
              ? "For example, tw produces tw:flex."
              : "For example, tw- produces tw-flex."}
          </p>
        </div>

        {/* Base font size setting */}
        <div className="mb-3">
          <FormField
            label="Base Font Size"
            initialValue={settings.baseFontSize || 16}
            onValueChange={(d) => {
              handleBaseFontSizeChange(d as any);
            }}
            placeholder="16"
            suffix="px"
            type="number"
            min={1}
            max={100}
          />
          <p className="text-xs text-muted-foreground mt-1">
            Pixel size of 1rem. The default is 16px.
          </p>
        </div>

        {settings.useTailwind4 && (
          <FormField
            label="Spacing Unit (--spacing)"
            initialValue={settings.tailwindSpacing ?? ""}
            placeholder={defaultTailwindSpacing}
            onValueChange={(value) =>
              onPreferenceChanged(
                "tailwindSpacing",
                String(value).trim().toLowerCase(),
              )
            }
            isValidText={isTailwindSpacing}
            disallowedMessage="Enter a positive length such as 0.5rem or 8px."
            hint={(value) => {
              const unit = tailwindSpacingPixels({
                baseFontSize: settings.baseFontSize,
                tailwindSpacing: value,
              });
              return (
                <>
                  Use rem or px. <code>{prefixUtilities("p-4", settings)}</code>{" "}
                  gives {Number((4 * unit).toFixed(5))}px of padding. Clear to
                  use {defaultTailwindSpacing}.
                </>
              );
            }}
          />
        )}

        {/* Threshold percent setting */}
        <div className="mb-3">
          <FormField
            label="Rounding Threshold"
            initialValue={settings.thresholdPercent ?? 15}
            onValueChange={(d) => {
              handleThresholdPercentChange(d as any);
            }}
            placeholder="15"
            suffix="%"
            type="number"
            min={0}
            max={50}
          />
          <p className="text-xs text-muted-foreground mt-1">
            {settings.useTailwind4
              ? "Use exact v4 sizes when available. Only round other values within this limit."
              : "Maximum difference allowed when rounding sizes."}
          </p>
        </div>

        {/* Base font family setting */}
        <div className="mb-3">
          <FormField
            label="Base Font Family"
            initialValue={settings.baseFontFamily || ""}
            onValueChange={(d) => {
              handleBaseFontFamilyChange(String(d));
            }}
            placeholder="sans-serif"
            helpText="Font family that won't be included in generated classes."
            type="text"
          />
          <p className="text-xs text-muted-foreground mt-1">
            Skip the font utility for this family.
          </p>
        </div>
        <div className="mb-3">
          <FormField
            type="json"
            label="Font Family Custom Config"
            initialValue={
              settings.fontFamilyCustomConfig
                ? JSON.stringify(settings.fontFamilyCustomConfig)
                : ""
            }
            onValueChange={(d) => {
              handleFontFamilyCustomConfigChange(String(d));
            }}
            placeholder="Your custom config"
            helpText="Paste your Tailwind font family configuration as JSON."
          />
          <div className="text-xs text-muted-foreground mt-1">
            Map font families to Tailwind utilities such as{" "}
            <code>font-display</code>.
            <pre className="mt-2 rounded-lg bg-muted p-2 whitespace-pre-wrap wrap-anywhere">
              {`{
  "sans":["Arial","verdana"],
  "display":["Times","Roboto"],
  "comic":["Comic Sans MS"]
}`}
            </pre>
          </div>
        </div>
      </div>
    </details>
  );
};
