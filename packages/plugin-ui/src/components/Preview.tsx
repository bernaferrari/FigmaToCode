import React from "react";
import { HTMLPreview } from "types";
import { Maximize2, Minimize2, MonitorSmartphone, Circle } from "lucide-react";
import { embedPreviewPlaceholders } from "../lib/utils";
import { Button } from "./ui/button";

// Update the component props to receive state from parent
const Preview: React.FC<{
  htmlPreview: HTMLPreview;
  roomy?: boolean;
  expanded: boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  bgColor: "white" | "black";
  setBgColor: React.Dispatch<React.SetStateAction<"white" | "black">>;
}> = (props) => {
  const { htmlPreview, expanded, setExpanded, bgColor, setBgColor } = props;

  const content = React.useMemo(
    () => embedPreviewPlaceholders(htmlPreview.content),
    [htmlPreview.content],
  );

  const stageRef = React.useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = React.useState(240);
  React.useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      setAvailableWidth(entry.contentRect.width);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);
  const viewport = htmlPreview.viewport ?? htmlPreview.size;
  const width = Math.max(1, viewport.width);
  const height = Math.max(1, viewport.height);
  const scale = expanded
    ? availableWidth / width
    : props.roomy
      ? Math.min(availableWidth / width, 1, 240 / height)
      : Math.min(availableWidth / width, 240 / width, 120 / height);
  // Scale before painting text while keeping the design's authored layout dimensions.
  const previewDocument = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>*{box-sizing:border-box}html,body{margin:0;overflow:hidden}body{width:${width}px;height:${height}px;zoom:${scale};font-family:Arial,sans-serif}p{margin:0}</style>${content}`;

  return (
    <div
      data-slot="design-preview"
      className="flex flex-col w-full bg-card rounded-xl border border-border"
    >
      {/* Header with view mode controls */}
      <div className="flex justify-between items-center px-3 py-2 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <MonitorSmartphone size={16} />
          Design reference
        </h3>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setBgColor(bgColor === "white" ? "black" : "white")}
            className="mr-1 rounded-sm text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-700"
            aria-label={`Switch the preview to ${bgColor === "white" ? "black" : "white"} background.\nUseful to avoid black text on black background.`}
            title={`Switch the preview to ${bgColor === "white" ? "black" : "white"} background.\nUseful to avoid black text on black background.`}
          >
            <Circle size={14} fill={bgColor} className="stroke-current" />
          </Button>

          {/* Expand/Collapse Button */}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setExpanded(!expanded)}
            className="rounded-sm text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-700"
            aria-label={expanded ? "Minimize preview" : "Maximize preview"}
            title={expanded ? "Minimize preview" : "Maximize preview"}
          >
            {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </Button>
        </div>
      </div>

      <div
        ref={stageRef}
        data-slot="design-stage"
        style={{
          backgroundImage:
            "radial-gradient(var(--border) .8px, transparent 1px)",
          backgroundSize: "14px 14px",
          backgroundPosition: "center",
        }}
        className={`grid min-h-24 justify-items-center bg-muted/50 p-3 ${props.roomy ? "overflow-clip" : "max-h-[70vh] overflow-auto"}`}
      >
        <div
          className="relative my-auto overflow-clip rounded-sm ring-1 ring-border"
          style={{
            width: width * scale,
            height: height * scale,
            backgroundColor: bgColor,
          }}
        >
          <iframe
            title="Design reference rendered in HTML"
            sandbox=""
            tabIndex={-1}
            className="pointer-events-none absolute inset-0 block size-full border-0"
            srcDoc={previewDocument}
          />
        </div>
      </div>

      {/* Footer with size info */}
      <div className="px-3 py-1.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center justify-between border-t border-neutral-200 dark:border-neutral-700">
        <span>
          {htmlPreview.size.width.toFixed(0)}×
          {htmlPreview.size.height.toFixed(0)}px
        </span>
      </div>
    </div>
  );
};

export default Preview;
