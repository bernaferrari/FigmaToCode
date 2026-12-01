import type { PluginSettings } from "types";
import type { NormalizedNode } from "../../normalizedNode";
import { composeMain } from "../../compose/composeMain";
import { flutterMain } from "../../flutter/flutterMain";
import { htmlMain } from "../../html/htmlMain";
import { swiftuiMain } from "../../swiftui/swiftuiMain";
import {
  tailwindMain,
  tailwindCodeGenTextStyles,
  type TailwindTextStyle,
} from "../../tailwind/tailwindMain";

export async function renderSelection(
  nodes: NormalizedNode[],
  settings: PluginSettings,
) {
  switch (settings.framework) {
    case "Tailwind": {
      const styles: TailwindTextStyle[] = [];
      const code = await tailwindMain(nodes, settings, styles);
      return { code, textStyles: tailwindCodeGenTextStyles(styles) };
    }
    case "Flutter":
    case "SwiftUI":
    case "Compose": {
      const styles: string[] = [];
      const generator = {
        Flutter: flutterMain,
        SwiftUI: swiftuiMain,
        Compose: composeMain,
      }[settings.framework];
      const code = generator(nodes, settings, styles);
      return {
        code,
        textStyles:
          styles.join("\n// ---\n") || "// No text styles in this selection",
      };
    }
    case "HTML":
    default: {
      const { html, textStyles } = await htmlMain(nodes, settings);
      return { code: html, textStyles };
    }
  }
}

export async function convertToCode(
  nodes: NormalizedNode[],
  settings: PluginSettings,
) {
  return (await renderSelection(nodes, settings)).code;
}
