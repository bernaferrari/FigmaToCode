"use client";

import { PluginUI, type ConversionStatus } from "plugin-ui";
import { Layers, ChevronDown } from "lucide-react";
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
  { value: "poster", label: "Print shop" },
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
  const [selection, setSelection] = useState<SampleSelection>("poster");
  const [settings, setSettings] = useState(defaultPluginSettings);
  const [rendered, setRendered] = useState<{
    settings: PluginSettings;
    selection: SampleSelection;
    result: SampleResult;
  } | null>(null);
  // Keep the iframe and panel geometry stable while a new export is pending.
  const previous =
    rendered?.selection === selection &&
    rendered.result.status.type === "complete"
      ? rendered
      : null;
  const sample: SampleResult =
    selection !== "empty" &&
    rendered?.settings === settings &&
    rendered.selection === selection
      ? rendered.result
      : previous
        ? { ...previous.result, status: { type: "loading" } }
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
      className="playground"
    >
      <PluginUI
        samplePicker={
          <label className="sample-picker">
            <Layers size={18} aria-hidden="true" />
            <span>Sample layer</span>
            <select
              aria-label="Sample layer"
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
            <ChevronDown size={16} aria-hidden="true" />
          </label>
        }
        {...sample}
        outputSettings={
          sample.status.type === "loading" ? previous?.settings : settings
        }
        settings={settings}
        selectedFramework={settings.framework}
        setSelectedFramework={(framework) =>
          handlePreferenceChanged("framework", framework)
        }
        onPreferenceChanged={handlePreferenceChanged}
        gradients={[]}
      />
    </section>
  );
}
