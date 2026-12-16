import type { TailwindSettings } from "./types";

export const defaultTailwindSpacing = "0.25rem";

// A fixed CSS length can be resolved at export time. Keep arbitrary CSS out
// of the generated @theme block, including settings from older plugin builds.
export function parseTailwindSpacing(value: unknown) {
  if (typeof value !== "string") return;
  const css = value.trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?|\.\d+)(rem|px)$/.exec(css);
  if (!match) return;
  const amount = Number(match[1]);
  if (!(amount > 0 && Number.isFinite(amount))) return;
  return { css, amount, unit: match[2] };
}

export function isTailwindSpacing(value: unknown): value is string {
  return value === "" || !!parseTailwindSpacing(value);
}

export function tailwindSpacingPixels(
  settings: Pick<TailwindSettings, "baseFontSize" | "tailwindSpacing">,
): number {
  const root = settings.baseFontSize || 16;
  const spacing = parseTailwindSpacing(settings.tailwindSpacing);
  if (!spacing) return root / 4;
  return spacing.unit === "rem" ? spacing.amount * root : spacing.amount;
}
