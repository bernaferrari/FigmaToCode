import type { ReactNode } from "react";
import { cn } from "../lib/utils";
import { useCopyFeedback } from "./useCopyFeedback";

export function PaletteSwatch({
  value,
  label,
  background,
  opacity = 1,
  disabled,
  children,
}: {
  value: string;
  label: string;
  background: string;
  opacity?: number;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const { status, copyValue } = useCopyFeedback(value);
  const feedback =
    status === "copied" ? "Copied" : status === "failed" ? "Copy failed" : "";

  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-label={label}
        title={value}
        disabled={disabled}
        onClick={copyValue}
        className={cn(
          "relative isolate flex h-16 w-full items-center justify-center overflow-hidden rounded-lg px-1 text-xs shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default",
          opacity < 1 &&
            "bg-background bg-[conic-gradient(var(--border)_25%,transparent_0_50%,var(--border)_0_75%,transparent_0)] bg-[length:12px_12px]",
          status === "copied" && "ring-2 ring-primary",
          status === "failed" && "ring-2 ring-destructive",
        )}
      >
        <span
          aria-hidden="true"
          className="absolute inset-0 -z-10"
          style={{ background, opacity }}
        />
        <span
          aria-hidden="true"
          className={cn(
            "flex min-w-0 flex-col items-center",
            feedback && "invisible",
          )}
        >
          {children}
        </span>
        {feedback && (
          <span
            aria-hidden="true"
            className="absolute rounded-md bg-background px-2 py-1 font-medium text-foreground"
          >
            {feedback}
          </span>
        )}
      </button>
      <output className="sr-only">{feedback}</output>
    </div>
  );
}
