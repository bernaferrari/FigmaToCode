"use client";

import { PluginUI, type ConversionStatus } from "plugin-ui";
import { useEffect, useState } from "react";
import type {
  GeneratedFile,
  HTMLPreview,
  PluginSettings,
  SolidColorConversion,
} from "types";
import { defaultPluginSettings } from "types/src/defaultSettings";
import type { SampleSelection } from "./sampleSelection";

const selections: { value: SampleSelection; label: string }[] = [
  { value: "card", label: "Library card" },
  { value: "grid", label: "Grid with overlay" },
  { value: "icon", label: "Vector icon" },
  { value: "empty", label: "No selection" },
];
const emptyPreview: HTMLPreview = {
  size: { width: 0, height: 0 },
  content: "",
};

type SampleResult = {
  status: ConversionStatus;
  code: string;
  files: GeneratedFile[];
  htmlPreview: HTMLPreview;
  warnings: string[];
  colors: SolidColorConversion[];
};

export default function PreviewLab() {
  const [selection, setSelection] = useState<SampleSelection>("card");
  const [settings, setSettings] = useState(defaultPluginSettings);
  const [rendered, setRendered] = useState<{
    settings: PluginSettings;
    selection: SampleSelection;
    result: SampleResult;
  } | null>(null);
  const sample: SampleResult =
    selection !== "empty" &&
    rendered?.settings === settings &&
    rendered.selection === selection
      ? rendered.result
      : {
          status: { type: selection === "empty" ? "empty" : "loading" },
          code: "",
          files: [],
          warnings: [],
          colors: [],
          htmlPreview: emptyPreview,
        };
  useEffect(() => {
    if (selection === "empty") return;
    let current = true;
    void import("./sampleSelection")
      .then(({ renderSample }) => renderSample(selection, settings))
      .then((result) => {
        if (current)
          setRendered({
            settings,
            selection,
            result: { status: { type: "complete" }, ...result },
          });
      })
      .catch((error: unknown) => {
        if (current)
          setRendered({
            settings,
            selection,
            result: {
              status: {
                type: "error",
                message:
                  error instanceof Error
                    ? error.message
                    : "Could not render this selection.",
              },
              code: "",
              files: [],
              warnings: [],
              colors: [],
              htmlPreview: emptyPreview,
            },
          });
      });
    return () => {
      current = false;
    };
  }, [selection, settings]);

  const handlePreferenceChanged = (
    key: keyof PluginSettings,
    value: PluginSettings[keyof PluginSettings],
  ) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  return (
    <section
      id="preview"
      aria-label="Interactive conversion example"
      className="w-full min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border border-border bg-background shadow-lg"
    >
      <label className="flex items-center justify-between gap-3 border-b border-border bg-muted px-4 py-2 text-sm font-medium">
        Sample layer
        <select
          className="min-h-10 rounded-md border border-border bg-background px-2 text-foreground"
          value={selection}
          onChange={(event) => {
            const next = selections.find(
              ({ value }) => value === event.target.value,
            );
            if (next) setSelection(next.value);
          }}
        >
          {selections.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="h-[clamp(27rem,64vh,39rem)]">
        <PluginUI
          {...sample}
          settings={settings}
          selectedFramework={settings.framework}
          setSelectedFramework={(framework) =>
            handlePreferenceChanged("framework", framework)
          }
          onPreferenceChanged={handlePreferenceChanged}
          gradients={[]}
        />
      </div>
    </section>
  );
}
