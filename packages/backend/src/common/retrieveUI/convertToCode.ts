import type { GeneratedFile, PluginSettings } from "types";
import type { NormalizedNode } from "../../normalizedNode";
import { composeMain } from "../../compose/composeMain";
import { flutterMain } from "../../flutter/flutterMain";
import { htmlMain } from "../../html/htmlMain";
import { swiftuiMain } from "../../swiftui/swiftuiMain";
import { canRenderLayer, unsupportedLayerMessage } from "../layerSupport";
import { conversionDiagnostics } from "../conversionDiagnostics";
import type { ProjectMetadata } from "../projectFiles";
import {
  tailwindMain,
  tailwindCodeGenTextStyles,
  type TailwindTextStyle,
} from "../../tailwind/tailwindMain";

export async function renderSelection(
  nodes: NormalizedNode[],
  settings: PluginSettings,
): Promise<{
  code: string;
  files: GeneratedFile[];
  textStyles: string;
  diagnostics: string[];
  project?: ProjectMetadata;
}> {
  const files: GeneratedFile[] = [];
  const diagnostics = conversionDiagnostics(nodes, settings);
  const reported = new Set(diagnostics);
  const reportWarning = (message: string) => {
    if (reported.has(message)) return;
    reported.add(message);
    diagnostics.push(message);
  };
  // Full project modes can produce wrapper code even when no layer renders.
  if (
    nodes.length > 0 &&
    !nodes.some((node) =>
      canRenderLayer(node, settings.framework, settings.embedVectors),
    )
  ) {
    for (const node of nodes)
      reportWarning(unsupportedLayerMessage(node, settings.framework));
    return { code: "", files, textStyles: "", diagnostics };
  }
  switch (settings.framework) {
    case "Tailwind": {
      const styles: TailwindTextStyle[] = [];
      const code = await tailwindMain(nodes, settings, styles, reportWarning);
      return {
        code,
        files,
        textStyles: tailwindCodeGenTextStyles(styles),
        diagnostics,
      };
    }
    case "Flutter":
    case "SwiftUI":
    case "Compose": {
      const styles: string[] = [];
      let code: string;
      let project: ProjectMetadata | undefined;
      if (settings.framework === "Flutter") {
        const output = flutterMain(
          nodes,
          settings,
          styles,
          files,
          reportWarning,
        );
        code = output.code;
        project = { kind: "flutter", dependencies: output.dependencies };
      } else if (settings.framework === "Compose") {
        const output = composeMain(nodes, settings, styles, reportWarning);
        code = output.code;
        if (output.entry) project = { kind: "compose", entry: output.entry };
      } else {
        code = swiftuiMain(nodes, settings, styles, reportWarning);
      }
      return {
        code,
        files,
        diagnostics,
        project,
        textStyles:
          styles.join("\n// ---\n") || "// No text styles in this selection",
      };
    }
    case "HTML":
    default: {
      const { html, textStyles, entry } = await htmlMain(
        nodes,
        settings,
        false,
        reportWarning,
      );
      return {
        code: html,
        files,
        textStyles,
        diagnostics,
        project: entry ? { kind: "styled-components", entry } : undefined,
      };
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
