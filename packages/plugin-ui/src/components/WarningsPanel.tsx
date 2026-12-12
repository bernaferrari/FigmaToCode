import { useState } from "react";
import { AlertTriangle, ChevronDown } from "lucide-react";
import type { Warning } from "types";
import { ScrollArea } from "./ui/scroll-area";

const WarningsPanel = ({ warnings }: { warnings: Warning[] }) => {
  const [open, setOpen] = useState(true);
  if (!warnings.length) return null;

  return (
    <section className="w-full rounded-lg border border-amber-300/60 bg-amber-50 text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-100">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium"
      >
        <AlertTriangle size={15} aria-hidden="true" />
        {warnings.length === 1
          ? "Conversion warning"
          : `${warnings.length} conversion warnings`}
        <ChevronDown
          size={15}
          className={`ml-auto ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <ScrollArea viewportClassName="max-h-48">
          <ul className="list-disc space-y-1 px-8 pb-3 text-xs leading-relaxed">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </section>
  );
};

export default WarningsPanel;
