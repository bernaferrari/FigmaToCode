import type { GeneratedFile, PluginSettings } from "types";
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
  const files: GeneratedFile[] = [];
  switch (settings.framework) {
    case "Tailwind": {
      const styles: TailwindTextStyle[] = [];
      const code = await tailwindMain(nodes, settings, styles);
      return { code, files, textStyles: tailwindCodeGenTextStyles(styles) };
    }
    case "Flutter":
    case "SwiftUI":
    case "Compose": {
      const styles: string[] = [];
      const code =
        settings.framework === "Flutter"
          ? flutterMain(nodes, settings, styles, files)
          : (settings.framework === "SwiftUI" ? swiftuiMain : composeMain)(
              nodes,
              settings,
              styles,
            );
      return {
        code,
        files,
        textStyles:
          styles.join("\n// ---\n") || "// No text styles in this selection",
      };
    }
    case "HTML":
    default: {
      const { html, textStyles } = await htmlMain(nodes, settings);
      return { code: html, files, textStyles };
    }
  }
}

export async function convertToCode(
  nodes: NormalizedNode[],
  settings: PluginSettings,
) {
  const { code, files } = await renderSelection(nodes, settings);
  // String-only callers must receive every source file needed to use a snippet.
  return [
    ...files.map((file) => `/* Save as ${file.name}:\n${file.code}\n*/`),
    code,
  ].join("\n");
}
