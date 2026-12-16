"use client";

import { Copy, Check, TriangleAlert } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./ui/button";
import { useCopyFeedback } from "./useCopyFeedback";

interface CopyButtonProps {
  value: string;
  label?: string;
  className?: string;
  showLabel?: boolean;
  successDuration?: number;
  disabled?: boolean;
}

export function CopyButton({
  value,
  label,
  className,
  showLabel = true,
  successDuration = 1500,
  disabled,
}: CopyButtonProps) {
  const { status, copyValue } = useCopyFeedback(value, successDuration);
  const copied = status === "copied";
  const failed = status === "failed";
  const Icon = failed ? TriangleAlert : copied ? Check : Copy;
  return (
    <Button
      variant="ghost"
      size={showLabel ? "default" : "icon"}
      onClick={copyValue}
      disabled={disabled}
      className={cn(
        "min-h-8 rounded-lg transition-colors",
        copied
          ? "bg-emerald-100 text-emerald-900 hover:bg-emerald-100 hover:text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-950 dark:hover:text-emerald-200"
          : failed
            ? "bg-red-100 text-red-900 hover:bg-red-100 hover:text-red-900 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-950 dark:hover:text-red-200"
            : "bg-foreground text-background hover:bg-foreground/85 hover:text-background dark:hover:bg-foreground/85",
        className,
      )}
      aria-label={
        failed
          ? "Copy failed. Try again"
          : copied
            ? "Copied!"
            : (label ?? "Copy to clipboard")
      }
      title={failed ? "Copy failed. Try again" : undefined}
    >
      <Icon className="size-4" aria-hidden="true" />
      {showLabel && (
        <span
          aria-hidden="true"
          className={cn(
            "inline-block shrink-0 text-center leading-[1.55]",
            label ? "min-w-[5.6em]" : "w-[3.6em]",
          )}
        >
          {failed ? "Retry" : copied ? "Copied" : (label ?? "Copy")}
        </span>
      )}
      <output className="sr-only">
        {failed ? "Copy failed" : copied ? "Copied to clipboard" : ""}
      </output>
    </Button>
  );
}
