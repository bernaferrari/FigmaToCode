import { useEffect, useState } from "react";
import { ArrowUpRight, Copy, Check, LockKeyhole } from "lucide-react";
import { Wordmark } from "./Wordmark";
import { Button } from "./ui/button";

const project = "https://github.com/bernaferrari/FigmaToCode";
const links = [
  ["Source code", project],
  ["Supported features and limitations", project + "/blob/main/KNOWN_GAPS.md"],
  ["Report an issue", project + "/issues"],
];

const About = ({
  onCopySelectionJson,
}: {
  onCopySelectionJson?: () => Promise<boolean>;
}) => {
  const [copyState, setCopyState] = useState<
    "idle" | "copying" | "copied" | "failed"
  >("idle");

  useEffect(() => {
    if (copyState !== "copied") return;
    const timer = setTimeout(() => setCopyState("idle"), 1500);
    return () => clearTimeout(timer);
  }, [copyState]);

  const copySelectionJson = async () => {
    if (!onCopySelectionJson) return;
    setCopyState("copying");
    try {
      setCopyState((await onCopySelectionJson()) ? "copied" : "failed");
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <div className="mx-auto max-w-xl p-4 text-[13px] leading-relaxed">
      <header className="text-center">
        <h2 className="sr-only">Figma to Code</h2>
        <Wordmark className="mx-auto w-full max-w-[300px] [--paper:var(--background)] [--blue:#1958f6] [--caret:#00a76d] dark:[--blue:#90b3ff] dark:[--caret:#bafb57]" />
        <p className="mt-2 text-xs text-muted-foreground">
          By{" "}
          <a
            className="underline underline-offset-2"
            href="https://github.com/bernaferrari"
            target="_blank"
            rel="noreferrer"
          >
            Bernardo Ferrari
          </a>
        </p>
      </header>
      <p className="my-4">
        Select a frame or layer in Figma. Choose HTML, Tailwind, Flutter,
        SwiftUI, or Compose to preview and copy the code.
      </p>
      <div className="flex gap-3 rounded-xl bg-emerald-50 p-3 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-100">
        <LockKeyhole className="mt-0.5 size-4 shrink-0" />
        <div>
          <h3 className="font-semibold">Your design stays in Figma</h3>
          <p className="mt-1">
            The plugin processes your selection locally. It makes no network
            requests and collects no analytics.
          </p>
        </div>
      </div>
      <nav
        aria-label="Project resources"
        className="my-3 divide-y divide-border"
      >
        {links.map(([label, href]) => (
          <a
            key={href}
            className="flex gap-3 items-center justify-between py-2.5 font-medium hover:underline underline-offset-4"
            href={href}
            target="_blank"
            rel="noreferrer"
          >
            {label}
            <ArrowUpRight
              size={16}
              aria-hidden="true"
              className="shrink-0 text-muted-foreground"
            />
          </a>
        ))}
      </nav>
      {onCopySelectionJson && (
        <section className="rounded-xl border bg-card p-4">
          <h3 className="font-semibold">Troubleshooting</h3>
          <p className="mt-1 mb-3 text-muted-foreground">
            Copy your selection as JSON to help reproduce a bug. Review it for
            private text and layer names before sharing.
          </p>
          <Button
            variant="outline"
            onClick={copySelectionJson}
            disabled={copyState === "copying"}
            className="text-xs"
          >
            {copyState === "copied" ? <Check /> : <Copy />}
            <span aria-live="polite">
              {copyState === "copied"
                ? "Copied!"
                : copyState === "copying"
                  ? "Copying…"
                  : "Copy Selection JSON"}
            </span>
          </Button>
          {copyState === "failed" && (
            <p role="alert" className="mt-2">
              Could not copy the selection to your clipboard.
            </p>
          )}
        </section>
      )}
      <footer className="mt-5 text-xs text-muted-foreground">
        Open source under GPL-3.0 ·{" "}
        <a
          href="https://twitter.com/bernaferrari"
          className="underline underline-offset-2"
          target="_blank"
          rel="noreferrer"
        >
          @bernaferrari
        </a>
      </footer>
    </div>
  );
};

export default About;
