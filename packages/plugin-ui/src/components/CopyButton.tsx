"use client";

import { Copy, Check, TriangleAlert } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./ui/button";
import { useCopyFeedback } from "./useCopyFeedback";

interface CopyButtonProps {
  value: string;
  className?: string;
  showLabel?: boolean;
  successDuration?: number;
  disabled?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function CopyButton({
  value,
  className,
  showLabel = true,
  successDuration = 1500,
  disabled,
  onMouseEnter,
  onMouseLeave,
}: CopyButtonProps) {
  const { status, copyValue } = useCopyFeedback(value, successDuration);
  const isCopied = status === "copied";
  const failed = status === "failed";

  return (
    <Button
      variant="ghost"
      size={showLabel ? "default" : "icon"}
      onClick={copyValue}
      disabled={disabled}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={cn(
        "transition-colors duration-300 ease-[cubic-bezier(0.165,0.85,0.45,1)]",
        "bg-neutral-100 text-neutral-800 shadow-sm ring-1 ring-neutral-200 hover:bg-neutral-200 hover:text-neutral-950 dark:bg-neutral-800/90 dark:text-neutral-200 dark:ring-white/10 dark:hover:bg-neutral-600 dark:hover:text-white dark:hover:ring-white/20",
        className,
      )}
      aria-label={
        failed
          ? "Copy failed. Try again"
          : isCopied
            ? "Copied!"
            : "Copy to clipboard"
      }
      title={failed ? "Copy failed. Try again" : undefined}
    >
      <span className={cn("relative h-5 w-5 shrink-0")} aria-hidden="true">
        <span
          className={cn(
            "absolute inset-0 flex items-center justify-center",
            "transition-all duration-300 ease-[cubic-bezier(0.165,0.85,0.45,1)]",
            "motion-reduce:transition-none",
            isCopied ? "scale-50 opacity-0" : "scale-100 opacity-100",
          )}
        >
          {failed ? (
            <TriangleAlert className="h-4 w-4" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </span>
        <span
          className={cn(
            "absolute inset-0 flex items-center justify-center",
            "transition-all duration-300 ease-[cubic-bezier(0.165,0.85,0.45,1)]",
            "motion-reduce:transition-none",
            isCopied ? "scale-100 opacity-100" : "scale-50 opacity-0",
          )}
        >
          <Check className="h-4 w-4" />
        </span>
      </span>

      {showLabel && (
        <span className="grid place-items-center" aria-hidden="true">
          <span className="invisible col-start-1 row-start-1">Copied</span>
          <span className="col-start-1 row-start-1">
            {failed ? "Retry" : isCopied ? "Copied" : "Copy"}
          </span>
        </span>
      )}
      <output className="sr-only">
        {failed ? "Copy failed" : isCopied ? "Copied to clipboard" : ""}
      </output>
    </Button>
  );
}
