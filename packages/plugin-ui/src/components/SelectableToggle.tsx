import { useId } from "react";
import { Check } from "lucide-react";
import { cn } from "../lib/utils";

type SelectableToggleProps = {
  onSelect: (isSelected: boolean) => void;
  isSelected: boolean;
  title: string;
  description?: string;
};

export default function SelectableToggle({
  onSelect,
  isSelected,
  title,
  description,
}: SelectableToggleProps) {
  const descriptionId = useId();
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={title}
      aria-describedby={description ? descriptionId : undefined}
      title={description}
      onClick={() => onSelect(!isSelected)}
      className="group flex w-full items-center justify-between gap-4 text-left min-h-9 py-1.5 focus-visible:outline-offset-2"
    >
      <span className="text-[13px] leading-5 text-foreground">{title}</span>
      {description && (
        <span className="sr-only" id={descriptionId}>
          {description}
        </span>
      )}
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-5 w-[34px] shrink-0 items-center rounded-full p-[3px] transition-colors group-hover:ring-2 group-hover:ring-foreground/15",
          isSelected
            ? "bg-emerald-700 dark:bg-emerald-500"
            : "bg-neutral-400 dark:bg-neutral-600",
        )}
      >
        <Check
          size={11}
          strokeWidth={3}
          className={cn(
            "absolute left-1 text-white",
            !isSelected && "invisible",
          )}
        />
        <span
          className={cn(
            "size-3.5 rounded-full bg-white shadow-sm motion-safe:transition-transform",
            isSelected && "translate-x-3.5",
          )}
        />
      </span>
    </button>
  );
}
