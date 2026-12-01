import type { TailwindSettings } from "types";
import type { NormalizedNode } from "../../normalizedNode";
import {
  cssBoxShadow,
  visibleBoxShadows,
} from "../../html/builderImpl/htmlShadow";

export function tailwindShadow(
  settings: TailwindSettings,
  node: NormalizedNode,
): string {
  const shadows = visibleBoxShadows(node);
  if (!shadows.length) return "";

  // Use a named utility only when its entire CSS value matches the design.
  if (shadows.length === 1) {
    const [s] = shadows;
    const black = s.color.r === 0 && s.color.g === 0 && s.color.b === 0;
    if (
      black &&
      Math.abs(s.color.a - 0.05) < 0.0001 &&
      !s.spread &&
      s.offset.x === 0
    ) {
      if (s.type === "DROP_SHADOW" && s.offset.y === 1 && s.radius === 2)
        return settings.useTailwind4 ? "shadow-xs" : "shadow-sm";
      if (
        !settings.useTailwind4 &&
        s.type === "INNER_SHADOW" &&
        s.offset.y === 2 &&
        s.radius === 4
      )
        return "shadow-inner";
    }
  }
  return `shadow-[${shadows.map(cssBoxShadow).join(",").replaceAll(" ", "_")}]`;
}
