"use client";

import { PluginUI, type ConversionStatus } from "plugin-ui";
import Image from "next/image";
import { useEffect, useState } from "react";
import type {
  Framework,
  HTMLPreview,
  PluginSettings,
  SolidColorConversion,
} from "types";
import { defaultPluginSettings } from "types/src/defaultSettings";
import roundIcon from "../../../assets/icon_round.png";
import { cn } from "../lib/utils";
import type { SampleSelection } from "./sampleSelection";

const selections: { value: SampleSelection; label: string }[] = [
  { value: "card", label: "Library card" },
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
    rendered?.settings.framework === settings.framework &&
    rendered.selection === selection
      ? rendered.result
      : {
          status: { type: selection === "empty" ? "empty" : "loading" },
          code: "",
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

  const handleFrameworkChanged = (framework: Framework) => {
    setSettings((current) => ({ ...current, framework }));
  };

  return (
    <div className="isolate mx-auto grid max-w-[82rem] grid-cols-1 overflow-hidden rounded-2xl bg-[oklch(0.955_0.007_154)] shadow-[0_0_0_1px_oklch(0.18_0.02_154/7%),0_2px_4px_oklch(0_0_0/6%),0_24px_55px_-22px_oklch(0.18_0.03_154/22%),0_52px_100px_-44px_oklch(0.18_0.03_154/18%)] md:rounded-[1.6rem] min-[68rem]:grid-cols-[17.5rem_minmax(0,1fr)] dark:bg-[oklch(0.135_0.014_154)]">
      <aside
        className="flex min-w-0 flex-col bg-[oklch(0.16_0.018_154)] p-4.5 text-[oklch(0.96_0.007_154)] md:grid md:grid-cols-[minmax(13rem,0.7fr)_minmax(0,1.3fr)] md:gap-x-8 md:gap-y-6 md:p-5.5 min-[68rem]:flex min-[68rem]:p-5.5"
        aria-label="Preview controls"
      >
        <div>
          <span className="inline-flex items-center gap-2 font-mono text-[0.68rem] font-[680] tracking-[0.08em] text-[oklch(0.76_0.14_151)] uppercase">
            <span
              className="size-1.5 rounded-full bg-current shadow-[0_0_0_0.22rem_oklch(0.71_0.16_151/10%)]"
              aria-hidden="true"
            />{" "}
            Example file
          </span>
          <h3 className="mt-4 text-[1.4rem] font-[650] tracking-[-0.035em]">
            Choose a layer
          </h3>
          <p className="mt-2 text-[0.78rem] leading-[1.55] text-[oklch(0.7_0.015_154)]">
            Choose the card to explore auto layout, or the icon to try vector
            embedding.
          </p>
        </div>

        <div className="mt-7 flex flex-1 flex-col gap-4 md:mt-0 min-[68rem]:mt-9 min-[68rem]:gap-6">
          <section
            className="flex flex-col gap-3"
            aria-labelledby="state-control-label"
          >
            <div className="flex items-center gap-2.5">
              <span
                className="grid size-8 shrink-0 place-items-center rounded-[0.6rem] border border-[oklch(0.35_0.015_154)] bg-[oklch(0.2_0.018_154)] text-[oklch(0.78_0.08_151)] [&_svg]:size-4 [&_svg]:stroke-current [&_svg]:stroke-[1.55]"
                aria-hidden="true"
              >
                <StateIcon />
              </span>
              <div>
                <h4
                  className="text-[0.78rem] font-[640] text-[oklch(0.94_0.008_154)]"
                  id="state-control-label"
                >
                  Selection
                </h4>
              </div>
            </div>
            <div
              className="flex flex-col gap-1 rounded-xl border border-[oklch(0.3_0.015_154)] bg-[oklch(0.125_0.014_154)] p-1"
              aria-label="Choose a sample selection"
            >
              {selections.map((state) => (
                <button
                  className={cn(
                    "flex min-h-10.5 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-3 text-[0.74rem] font-[610] transition-[background-color,color,transform] duration-150 active:scale-[0.96] [&_svg]:size-3.5 [&_svg]:stroke-2",
                    selection === state.value
                      ? "bg-[oklch(0.28_0.025_154)] text-white shadow-[0_1px_1px_oklch(0_0_0/20%),inset_0_0_0_1px_oklch(1_0_0/4%)] [&_svg]:opacity-100"
                      : "bg-transparent text-[oklch(0.69_0.015_154)] hover:bg-[oklch(0.2_0.018_154)] hover:text-[oklch(0.94_0.008_154)] [&_svg]:opacity-0",
                  )}
                  data-active={selection === state.value}
                  type="button"
                  key={state.value}
                  onClick={() => setSelection(state.value)}
                  aria-pressed={selection === state.value}
                >
                  <span>{state.label}</span>
                  <CheckIcon />
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="mt-8 flex items-end justify-between gap-4 border-t border-[oklch(0.3_0.015_154)] pt-4 md:col-span-full md:mt-0 min-[68rem]:mt-8">
          <div className="flex flex-col gap-0.5">
            <span className="text-[0.64rem] text-[oklch(0.62_0.012_154)]">
              Current target
            </span>
            <strong className="text-[0.78rem] font-[650]">
              {settings.framework}
            </strong>
          </div>
        </div>
      </aside>

      <div className="min-w-0 bg-[oklch(0.95_0.007_154)] dark:bg-[oklch(0.13_0.014_154)]">
        <div className="flex min-h-15 items-center justify-between gap-4 border-b border-border bg-[oklch(0.985_0.004_154)] px-[clamp(1rem,2vw,1.4rem)] dark:bg-[oklch(0.17_0.016_154)]">
          <div className="flex items-center gap-3">
            <span
              className="grid size-8 shrink-0 place-items-center rounded-[0.58rem] border border-border bg-white text-muted-foreground shadow-sm dark:bg-[oklch(0.21_0.016_154)] [&_svg]:size-4 [&_svg]:stroke-current [&_svg]:stroke-[1.55]"
              aria-hidden="true"
            >
              <PreviewIcon />
            </span>
            <strong className="text-[0.78rem] font-[650] text-site-ink">
              Plugin preview
            </strong>
          </div>
        </div>

        <div className="grid min-h-0 place-items-center bg-[linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] bg-size-[1.1rem_1.1rem] p-1 sm:p-2.5 md:min-h-180 md:bg-size-[1.5rem_1.5rem] md:p-[clamp(1rem,2.5vw,2rem)]">
          <PluginPreview
            {...sample}
            settings={settings}
            selectedFramework={settings.framework}
            setSelectedFramework={handleFrameworkChanged}
            onPreferenceChanged={handlePreferenceChanged}
          />
        </div>
      </div>
    </div>
  );
}

type PluginPreviewProps = SampleResult & {
  settings: PluginSettings;
  selectedFramework: Framework;
  setSelectedFramework: (framework: Framework) => void;
  onPreferenceChanged: (
    key: keyof PluginSettings,
    value: PluginSettings[keyof PluginSettings],
  ) => void;
};

function PluginPreview({
  code,
  status,
  htmlPreview,
  warnings,
  colors,
  settings,
  selectedFramework,
  setSelectedFramework,
  onPreferenceChanged,
}: PluginPreviewProps) {
  return (
    <article className="min-w-0 w-full max-w-190 overflow-hidden rounded-2xl border bg-[oklch(0.965_0.006_145)] shadow-[0_1px_2px_oklch(0_0_0/8%),0_12px_32px_oklch(0.18_0.03_154/12%),0_30px_60px_oklch(0.18_0.03_154/7%)] dark:bg-[oklch(0.205_0.015_154)]">
      <div className="overflow-hidden bg-white dark:bg-[oklch(0.12_0.04_266.7)]">
        <div className="flex h-10 items-center gap-2 bg-[oklch(0.19_0.008_154)] px-3 text-[0.7rem] font-[630] text-[oklch(0.97_0.005_154)]">
          <span
            className="grid size-6 shrink-0 place-items-center"
            aria-hidden="true"
          >
            <Image
              className="size-full object-contain [scale:1.42]"
              src={roundIcon}
              alt=""
              width={32}
              height={32}
            />
          </span>
          <span>Figma to Code</span>
        </div>
        <div className="h-136 md:h-164">
          <PluginUI
            code={code}
            status={status}
            selectedFramework={selectedFramework}
            setSelectedFramework={setSelectedFramework}
            htmlPreview={htmlPreview}
            settings={settings}
            onPreferenceChanged={onPreferenceChanged}
            colors={colors}
            gradients={[]}
            warnings={warnings}
          />
        </div>
      </div>
    </article>
  );
}

function StateIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none">
      <rect x="3" y="3" width="14" height="14" rx="3" />
      <path d="m6.75 10 2.05 2.05 4.45-4.45" />
    </svg>
  );
}

function PreviewIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none">
      <rect x="2.5" y="3.25" width="15" height="13.5" rx="2.5" />
      <path d="M2.5 7h15" />
      <path d="M5.5 5.15h.01M8 5.15h.01" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="m4 8.25 2.35 2.35L12 5" />
    </svg>
  );
}
