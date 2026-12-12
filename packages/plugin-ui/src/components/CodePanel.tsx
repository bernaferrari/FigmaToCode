/// <reference types="react-syntax-highlighter" />
import {
  Framework,
  DownloadProjectFormat,
  LocalCodegenPreferenceOptions,
  PluginSettings,
  SelectPreferenceOptions,
} from "types";
import { useMemo, useState } from "react";
import SyntaxHighlighter from "react-syntax-highlighter/dist/esm/prism-light";
import dart from "react-syntax-highlighter/dist/esm/languages/prism/dart";
import jsx from "react-syntax-highlighter/dist/esm/languages/prism/jsx";
import kotlin from "react-syntax-highlighter/dist/esm/languages/prism/kotlin";
import markup from "react-syntax-highlighter/dist/esm/languages/prism/markup";
import css from "react-syntax-highlighter/dist/esm/languages/prism/css";
import swift from "react-syntax-highlighter/dist/esm/languages/prism/swift";
import theme from "react-syntax-highlighter/dist/esm/styles/prism/coldark-dark";
import { CopyButton } from "./CopyButton";
import SettingsGroup from "./SettingsGroup";
import FrameworkTabs from "./FrameworkTabs";
import { TailwindSettings } from "./TailwindSettings";
import DownloadMenu from "./DownloadMenu";

for (const [name, grammar] of Object.entries({
  markup,
  css,
  dart,
  jsx,
  kotlin,
  swift,
})) {
  SyntaxHighlighter.registerLanguage(name, grammar);
}

interface CodePanelProps {
  code: string;
  conversionFailed: boolean;
  loading: boolean;
  selectedFramework: Framework;
  settings: PluginSettings | null;
  outputSettings?: PluginSettings;
  preferenceOptions: LocalCodegenPreferenceOptions[];
  selectPreferenceOptions: SelectPreferenceOptions[];
  onPreferenceChanged: (
    key: keyof PluginSettings,
    value: PluginSettings[keyof PluginSettings],
  ) => void;
  onDownloadProject?: (format: DownloadProjectFormat) => void;
  isDownloadingProject?: boolean;
  projectDownloadError?: string | null;
}

const CodePanel = (props: CodePanelProps) => {
  const initialLinesToShow = 25;
  const {
    code,
    loading,
    preferenceOptions,
    selectPreferenceOptions,
    selectedFramework,
    settings,
    outputSettings = settings,
    onPreferenceChanged,
    onDownloadProject,
    isDownloadingProject = false,
    projectDownloadError,
  } = props;
  const isCodeEmpty = code === "";
  const outputFramework = outputSettings?.framework ?? selectedFramework;
  const [preview, setPreview] = useState({
    code,
    outputSettings,
    expanded: false,
  });
  const sameExport =
    preview.code === code && preview.outputSettings === outputSettings;
  if (!sameExport) setPreview({ code, outputSettings, expanded: false });
  const isExpanded = sameExport && preview.expanded;
  const switchingFramework = loading && outputFramework !== selectedFramework;
  const settingsFramework = switchingFramework
    ? outputFramework
    : selectedFramework;
  const visibleSettings = switchingFramework
    ? (outputSettings ?? null)
    : settings;

  // Function to truncate code to a specific number of lines
  const truncateCode = (codeString: string, lines: number) => {
    const codeLines = codeString.split("\n");
    if (codeLines.length <= lines) {
      return codeString;
    }
    return codeLines.slice(0, lines).join("\n") + "\n...";
  };

  // Memoize the line count calculation to improve performance for large code blocks
  const lineCount = useMemo(() => code.split("\n").length, [code]);

  // Determine if code should be truncated
  const shouldTruncate = !isExpanded && lineCount > initialLinesToShow;
  const displayedCode = shouldTruncate
    ? truncateCode(code, initialLinesToShow)
    : code;
  const showMoreButton = lineCount > initialLinesToShow;
  // Memoized preference groups for better performance
  const {
    essentialPreferences,
    stylingPreferences,
    selectableSettingsFiltered,
  } = useMemo(() => {
    // Get preferences for the current framework
    const frameworkPreferences = preferenceOptions.filter((preference) =>
      preference.includedLanguages?.includes(settingsFramework),
    );

    // Define preference grouping based on property names
    const essentialPropertyNames = ["jsx"];
    const stylingPropertyNames = [
      "useTailwind4",
      "roundTailwindValues",
      "roundTailwindColors",
      "useColorVariables",
      "showLayerNames",
      "embedImages",
      "embedVectors",
    ];

    // Group preferences by category
    return {
      essentialPreferences: frameworkPreferences.filter((p) =>
        essentialPropertyNames.includes(p.propertyName),
      ),
      stylingPreferences: frameworkPreferences.filter((p) =>
        stylingPropertyNames.includes(p.propertyName),
      ),
      selectableSettingsFiltered: selectPreferenceOptions.filter((p) =>
        p.includedLanguages?.includes(settingsFramework),
      ),
    };
  }, [preferenceOptions, selectPreferenceOptions, settingsFramework]);

  const hasSettingsBeforeStyling =
    essentialPreferences.length > 0 || selectableSettingsFiltered.length > 0;

  return (
    <div className="w-full flex flex-col gap-2 mt-2">
      {!isCodeEmpty && (
        <div className="sticky top-0 z-20 flex items-center justify-between gap-2 bg-background py-1">
          <h3 className="text-base font-semibold">Code</h3>
          <div className="flex items-center gap-1.5">
            {onDownloadProject && (
              <DownloadMenu
                framework={outputFramework}
                onDownload={onDownloadProject}
                isDownloading={isDownloadingProject}
                disabled={loading}
              />
            )}
            <CopyButton value={code} disabled={loading} />
          </div>
        </div>
      )}

      {projectDownloadError && (
        <p className="text-sm text-destructive" role="alert">
          {projectDownloadError}
        </p>
      )}

      <div
        className="flex flex-col p-3 bg-card border rounded-lg text-sm"
        inert={switchingFramework}
      >
        {/* Essential settings always shown */}
        <SettingsGroup
          title=""
          settings={essentialPreferences}
          alwaysExpanded={true}
          selectedSettings={visibleSettings}
          onPreferenceChanged={onPreferenceChanged}
        />

        {/* Framework-specific options */}
        {selectableSettingsFiltered.length > 0 && (
          <div className="mb-2 flex flex-col gap-2 last:mb-0">
            {selectableSettingsFiltered.map((preference) => {
              // Regular toggle buttons for other options
              return (
                <FrameworkTabs
                  key={preference.propertyName}
                  label={preference.label}
                  options={preference.options}
                  selectedValue={
                    (visibleSettings?.[preference.propertyName] ??
                      preference.options.find((option) => option.isDefault)
                        ?.value ??
                      "") as string
                  }
                  onChange={(value) => {
                    onPreferenceChanged(preference.propertyName, value);
                  }}
                />
              );
            })}
          </div>
        )}

        {/* Styling preferences with custom prefix for Tailwind */}
        {(stylingPreferences.length > 0 ||
          settingsFramework === "Tailwind") && (
          <div className={hasSettingsBeforeStyling ? "mt-2" : undefined}>
            <SettingsGroup
              title="Styling Options"
              settings={stylingPreferences}
              selectedSettings={visibleSettings}
              onPreferenceChanged={onPreferenceChanged}
            >
              {settingsFramework === "Tailwind" && (
                <TailwindSettings
                  settings={visibleSettings}
                  onPreferenceChanged={onPreferenceChanged}
                />
              )}
            </SettingsGroup>
          </div>
        )}
      </div>

      <div>
        {isCodeEmpty ? (
          loading || props.conversionFailed ? null : (
            <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              No code was generated for the selected layers.
            </p>
          )
        ) : (
          <>
            <SyntaxHighlighter
              wrapLongLines={outputFramework === "Compose"}
              codeTagProps={
                outputFramework === "Compose"
                  ? { style: { overflowWrap: "anywhere" } }
                  : undefined
              }
              language={
                (outputFramework === "HTML" &&
                  (outputSettings?.htmlGenerationMode === "styled-components" ||
                    outputSettings?.htmlGenerationMode === "jsx")) ||
                (outputFramework === "Tailwind" &&
                  outputSettings?.tailwindGenerationMode === "jsx")
                  ? "jsx"
                  : outputFramework === "Flutter"
                    ? "dart"
                    : outputFramework === "SwiftUI"
                      ? "swift"
                      : outputFramework === "Compose"
                        ? "kotlin"
                        : "html"
              }
              style={theme}
              customStyle={{
                fontSize: 12,
                borderRadius: 8,
                marginTop: 0,
                marginBottom: 0,
                backgroundColor: "#1B1B1B",
              }}
            >
              {displayedCode}
            </SyntaxHighlighter>
            {showMoreButton && (
              <div className="flex justify-center dark:bg-[#1B1B1B] border-t dark:border-gray-700">
                <button
                  type="button"
                  onClick={() =>
                    setPreview({ ...preview, expanded: !isExpanded })
                  }
                  className="text-xs w-full flex justify-center py-3 text-blue-500 hover:text-blue-400 transition-colors"
                  aria-expanded={isExpanded}
                >
                  {isExpanded ? "Show less code" : "Show more code"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default CodePanel;
