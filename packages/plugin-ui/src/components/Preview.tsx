import React from "react";
import { HTMLPreview } from "types";
import { Maximize2, Minimize2, MonitorSmartphone, Circle } from "lucide-react";
import { embedPreviewPlaceholders } from "../lib/utils";
import { Button } from "./ui/button";

// Update the component props to receive state from parent
const Preview: React.FC<{
  htmlPreview: HTMLPreview;
  expanded: boolean;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  bgColor: "white" | "black";
  setBgColor: React.Dispatch<React.SetStateAction<"white" | "black">>;
}> = (props) => {
  const { htmlPreview, expanded, setExpanded, bgColor, setBgColor } = props;

  const previewDocument = React.useMemo(() => {
    const content = embedPreviewPlaceholders(htmlPreview.content);
    return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden}body{font-family:Arial,sans-serif}p{margin:0}</style>${content}`;
  }, [htmlPreview.content]);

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
  const stageHeight = expanded ? 180 : 120;
  const width = Math.max(1, htmlPreview.size.width);
  const height = Math.max(1, htmlPreview.size.height);
  const scale = Math.min(
    Math.min(availableWidth, expanded ? 320 : 240) / width,
    stageHeight / height,
  );

  return (
    <div className="flex flex-col w-full bg-card rounded-lg border border-border">
      {/* Header with view mode controls */}
      <div className="flex justify-between items-center px-3 py-2 border-b border-border">
        <h3 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
          <MonitorSmartphone size={16} />
          Preview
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
        className="grid place-items-center bg-muted/50 p-3"
        style={{ minHeight: stageHeight + 24 }}
      >
        <div
          className="relative overflow-hidden rounded-sm ring-1 ring-border"
          style={{
            width: width * scale,
            height: height * scale,
            backgroundColor: bgColor,
          }}
        >
          <iframe
            title="Generated design preview"
            sandbox=""
            tabIndex={-1}
            className="pointer-events-none absolute top-0 left-0 block origin-top-left border-0"
            style={{
              width,
              height,
              maxWidth: "none",
              transform: `scale(${scale})`,
            }}
            srcDoc={previewDocument}
          />
        </div>
      </div>

      {/* Footer with size info */}
      <div className="px-3 py-1.5 text-xs text-neutral-500 dark:text-neutral-400 flex items-center justify-between border-t border-neutral-200 dark:border-neutral-700">
        <span>
          {htmlPreview.size.width.toFixed(0)}×
          {htmlPreview.size.height.toFixed(0)}px
        </span>
      </div>
    </div>
  );
};

export default Preview;
