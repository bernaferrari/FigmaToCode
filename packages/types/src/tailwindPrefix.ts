import type { TailwindSettings } from "./types";

type PrefixSettings = Pick<
  TailwindSettings,
  "useTailwind4" | "customTailwindPrefix"
>;

export function tailwindPrefix(settings: PrefixSettings): string {
  const input = settings.customTailwindPrefix?.trim() ?? "";
  // Existing preferences may include the v3 dash when switching to v4.
  if (settings.useTailwind4) return input.toLowerCase().replace(/[^a-z]/g, "");
  return input.replace(/:$/, "-").replace(/[^a-zA-Z0-9_-]/g, "");
}

export function prefixUtilities(
  classes: string,
  settings: PrefixSettings,
): string {
  const prefix = tailwindPrefix(settings);
  if (!prefix) return classes;
  return classes.replace(/\S+/g, (utility) => {
    if (settings.useTailwind4) return prefix + ":" + utility;
    // Generated v3 utilities can be negative or contain colons inside arbitrary values.
    return utility.startsWith("-")
      ? "-" + prefix + utility.slice(1)
      : prefix + utility;
  });
}
