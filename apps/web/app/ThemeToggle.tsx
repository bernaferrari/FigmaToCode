"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useRef } from "react";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const menu = useRef<HTMLDetailsElement>(null);
  const choices = [
    ["system", "System"],
    ["light", "Light"],
    ["dark", "Dark"],
  ] as const;

  return (
    <details ref={menu} className="relative">
      <summary
        className="grid size-11 cursor-pointer list-none place-items-center rounded-lg text-muted-foreground hover:bg-site-ink/5 [&::-webkit-details-marker]:hidden"
        aria-label="Color theme"
        title="Color theme"
      >
        <Sun className="size-4 dark:hidden" aria-hidden="true" />
        <Moon className="hidden size-4 dark:block" aria-hidden="true" />
      </summary>
      <div
        className="absolute top-full right-0 z-10 mt-1 grid min-w-36 rounded-xl border border-border bg-background p-1 text-sm shadow-lg"
        aria-label="Color theme choices"
      >
        {choices.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={(theme ?? "system") === value}
            className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-left hover:bg-muted aria-pressed:bg-muted aria-pressed:font-semibold"
            onClick={() => {
              setTheme(value);
              if (menu.current) menu.current.open = false;
            }}
          >
            {value === "system" ? (
              <Monitor className="size-4" aria-hidden="true" />
            ) : value === "light" ? (
              <Sun className="size-4" aria-hidden="true" />
            ) : (
              <Moon className="size-4" aria-hidden="true" />
            )}
            {label}
          </button>
        ))}
      </div>
    </details>
  );
}
