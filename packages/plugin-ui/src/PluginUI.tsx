import Preview from "./components/Preview";
import GradientsPanel from "./components/GradientsPanel";
import ColorsPanel from "./components/ColorsPanel";
import { CopyButton } from "./components/CopyButton";
import CodePanel from "./components/CodePanel";
import EmptyState from "./components/EmptyState";
import About from "./components/About";
import { ComposeIcon } from "./components/ComposeIcon";
import WarningsPanel from "./components/WarningsPanel";
import {
  Framework,
  GeneratedFile,
  DownloadProjectFormat,
  HTMLPreview,
  LinearGradientConversion,
  PluginSettings,
  SolidColorConversion,
  Warning,
} from "types";
import {
  preferenceOptions,
  selectPreferenceOptions,
} from "./codegenPreferenceOptions";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { InfoIcon } from "lucide-react";
import React from "react";
import { Button } from "./components/ui/button";
import { ScrollArea } from "./components/ui/scroll-area";
import { TooltipProvider } from "./components/ui/tooltip";

export type ConversionStatus =
  | { type: "loading" | "empty" | "complete" }
  | { type: "error"; message: string };

type PluginUIProps = {
  samplePicker?: React.ReactNode;
  files?: GeneratedFile[];
  outputSettings?: PluginSettings;
  code: string;
  htmlPreview: HTMLPreview;
  warnings: Warning[];
  selectedFramework: Framework;
  setSelectedFramework: (framework: Framework) => void;
  settings: PluginSettings | null;
  onPreferenceChanged: (
    key: keyof PluginSettings,
    value: PluginSettings[keyof PluginSettings],
  ) => void;
  colors: SolidColorConversion[];
  gradients: LinearGradientConversion[];
  status: ConversionStatus;
  onCopySelectionJson?: () => Promise<boolean>;
  onDownloadProject?: (format: DownloadProjectFormat) => void;
  isDownloadingProject?: boolean;
  projectDownloadError?: string | null;
};

const tabs = [
  "HTML",
  "Tailwind",
  "Flutter",
  "SwiftUI",
  "Compose",
  "About",
] as const;
type OutputTab = (typeof tabs)[number];

function OutputTabs({
  id,
  selected,
  onSelect,
}: {
  id: string;
  selected: OutputTab;
  onSelect: (tab: OutputTab) => void;
}) {
  const tabList = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const slideOnSelection = useRef(false);

  useLayoutEffect(() => {
    const list = tabList.current;
    const highlight = indicator.current;
    const tab = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !highlight || !tab) return;

    const moveHighlight = (slide: boolean) => {
      const from = highlight.getBoundingClientRect();
      for (const animation of highlight.getAnimations()) animation.cancel();
      highlight.style.left = `${tab.offsetLeft}px`;
      highlight.style.top = `${tab.offsetTop}px`;
      highlight.style.width = `${tab.offsetWidth}px`;
      highlight.style.height = `${tab.offsetHeight}px`;
      if (!slide || !from.width) return;

      const to = highlight.getBoundingClientRect();
      if (
        !to.width ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return;
      highlight.animate(
        [
          {
            transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scaleX(${from.width / to.width})`,
          },
          { transform: "none" },
        ],
        { duration: 150, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" },
      );
    };

    moveHighlight(slideOnSelection.current);
    slideOnSelection.current = false;
    const observer = new ResizeObserver(() => {
      if (
        highlight.offsetLeft !== tab.offsetLeft ||
        highlight.offsetTop !== tab.offsetTop ||
        highlight.offsetWidth !== tab.offsetWidth ||
        highlight.offsetHeight !== tab.offsetHeight
      )
        moveHighlight(false);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [selected]);

  return (
    <div
      ref={tabList}
      role="tablist"
      tabIndex={-1}
      aria-label="Export outputs"
      className="relative isolate grid grid-cols-3 gap-1 rounded-lg bg-muted p-0.5 min-[320px]:grid-cols-[repeat(4,minmax(0,1fr))_2rem_2rem] dark:bg-card"
      onKeyDown={(event) => {
        const index = tabs.indexOf(selected);
        const offsets: Record<string, number> = {
          ArrowLeft: -1,
          ArrowRight: 1,
          Home: -index,
          End: tabs.length - 1 - index,
        };
        const offset = offsets[event.key];
        if (offset === undefined) return;
        event.preventDefault();
        slideOnSelection.current = false;
        const next = (index + offset + tabs.length) % tabs.length;
        onSelect(tabs[next]);
        event.currentTarget
          .querySelectorAll<HTMLElement>('[role="tab"]')
          [next]?.focus();
      }}
    >
      <span
        ref={indicator}
        aria-hidden="true"
        data-slot="output-tab-highlight"
        className="pointer-events-none absolute origin-top-left rounded-md bg-emerald-100 ring-1 ring-emerald-300 dark:bg-emerald-950 dark:ring-emerald-700"
      />
      {tabs.map((tab) => {
        const icon =
          tab === "Compose" ? (
            <ComposeIcon />
          ) : tab === "About" ? (
            <InfoIcon size={16} />
          ) : null;
        return (
          <Button
            key={tab}
            id={id + "-" + tab}
            role="tab"
            aria-controls={id + "-panel"}
            aria-selected={selected === tab}
            aria-label={icon ? tab : undefined}
            title={icon ? tab : undefined}
            tabIndex={selected === tab ? 0 : -1}
            variant="ghost"
            size="sm"
            className={`relative min-w-0 h-8 px-0.5 rounded-md text-xs transition-none hover:bg-transparent hover:text-foreground dark:hover:bg-transparent active:not-aria-[haspopup]:translate-y-0 ${icon ? "w-8 justify-self-center" : ""} ${
              selected === tab
                ? "font-semibold text-foreground"
                : "text-muted-foreground"
            } ${tab === "Compose" ? "hover:[&_svg]:brightness-90 dark:hover:[&_svg]:brightness-125" : ""}`}
            onClick={(event) => {
              slideOnSelection.current = tab !== selected && event.detail > 0;
              onSelect(tab);
            }}
          >
            {icon ?? tab}
          </Button>
        );
      })}
    </div>
  );
}

export const PluginUI = (props: PluginUIProps) => {
  const [showAbout, setShowAbout] = useState(false);
  const id = useId();
  const activeTab = showAbout ? "About" : props.selectedFramework;

  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [previewBgColor, setPreviewBgColor] = useState<"white" | "black">(
    "white",
  );

  const loading = props.status.type === "loading";

  const warnings = props.warnings ?? [];
  // Only the embedded Figma panel has a fixed height. The website scrolls as a page.
  const playground = Boolean(props.samplePicker);
  const OutputPanel = playground ? "div" : ScrollArea;

  return (
    <TooltipProvider>
      <div
        className={
          playground
            ? "bg-background text-foreground"
            : "flex flex-col h-full overflow-hidden bg-background text-foreground"
        }
      >
        <div data-slot="output-toolbar" className="px-2 py-1.5 dark:bg-card">
          {props.samplePicker}
          <OutputTabs
            id={id}
            selected={activeTab}
            onSelect={(tab) => {
              setShowAbout(tab === "About");
              if (tab !== "About") props.setSelectedFramework(tab);
            }}
          />
        </div>
        <div
          style={{
            height: 1,
            width: "100%",
            backgroundColor: "rgba(255,255,255,0.12)",
          }}
        ></div>
        <output className="sr-only">
          {loading && !showAbout ? "Updating export" : ""}
        </output>
        <OutputPanel
          key={showAbout ? "about" : "export"}
          className={playground ? undefined : "min-h-0 flex-1 overflow-hidden"}
          id={id + "-panel"}
          role="tabpanel"
          aria-labelledby={id + "-" + activeTab}
          aria-busy={loading && !showAbout}
          tabIndex={0}
        >
          {showAbout ? (
            <About onCopySelectionJson={props.onCopySelectionJson} />
          ) : props.status.type === "empty" ? (
            <div className="flex min-h-full items-center justify-center">
              <EmptyState />
            </div>
          ) : (
            <div
              data-slot="export-content"
              className="flex flex-col items-center px-3 pt-2 pb-3 gap-2 dark:bg-transparent"
            >
              {props.status.type === "error" && (
                <div
                  role="alert"
                  className="w-full rounded-lg border border-destructive/35 bg-destructive/5 p-3"
                >
                  <h3 className="text-sm font-semibold">Conversion failed</h3>
                  <p className="mt-1 break-words text-sm">
                    {props.status.message}
                  </p>
                </div>
              )}
              {props.htmlPreview.content && (
                <Preview
                  roomy={playground}
                  htmlPreview={props.htmlPreview}
                  expanded={previewExpanded}
                  setExpanded={setPreviewExpanded}
                  bgColor={previewBgColor}
                  setBgColor={setPreviewBgColor}
                />
              )}

              {warnings.length > 0 && <WarningsPanel warnings={warnings} />}

              <CodePanel
                agentContext={{
                  files: props.files ?? [],
                  diagnostics: warnings,
                  colors: props.colors,
                  gradients: props.gradients,
                }}
                playground={playground}
                code={props.code}
                loading={loading}
                conversionFailed={props.status.type === "error"}
                selectedFramework={props.selectedFramework}
                outputSettings={props.outputSettings}
                preferenceOptions={preferenceOptions}
                selectPreferenceOptions={selectPreferenceOptions}
                settings={props.settings}
                onPreferenceChanged={props.onPreferenceChanged}
                onDownloadProject={props.onDownloadProject}
                isDownloadingProject={props.isDownloadingProject}
                projectDownloadError={props.projectDownloadError}
              />

              {props.files?.map((file) => (
                <div key={file.name} className="flex w-full items-start gap-2">
                  <details className="min-w-0 flex-1">
                    <summary className="cursor-pointer py-2 text-sm">
                      {file.name}
                    </summary>
                    <pre className="max-h-64 overflow-auto rounded-lg bg-card p-3 text-xs">
                      {file.code}
                    </pre>
                  </details>
                  <CopyButton value={file.code} disabled={loading} />
                </div>
              ))}

              {props.colors.length > 0 && (
                <div data-slot="export-colors" className="mt-3 w-full">
                  <ColorsPanel colors={props.colors} disabled={loading} />
                </div>
              )}

              {props.gradients.length > 0 && (
                <div className="mt-3 w-full">
                  <GradientsPanel
                    gradients={props.gradients}
                    disabled={loading}
                  />
                </div>
              )}
            </div>
          )}
        </OutputPanel>
      </div>
    </TooltipProvider>
  );
};
