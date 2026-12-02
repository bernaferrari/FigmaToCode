import type { PluginSettings } from "types";
import { renderSelection } from "backend";
import { nodesToJSON } from "backend/src/altNodes/jsonNodeConversion";
import { retrieveGenericSolidUIColors } from "backend/src/common/retrieveUI/retrieveColors";

const targets = new Map<string, Partial<PluginSettings>>([
  ["html", { framework: "HTML", htmlGenerationMode: "html" }],
  ["html_jsx", { framework: "HTML", htmlGenerationMode: "jsx" }],
  ["html_svelte", { framework: "HTML", htmlGenerationMode: "svelte" }],
  [
    "html_styled_components",
    { framework: "HTML", htmlGenerationMode: "styled-components" },
  ],
  ["tailwind", { framework: "Tailwind", tailwindGenerationMode: "html" }],
  ["tailwind_jsx", { framework: "Tailwind", tailwindGenerationMode: "jsx" }],
  ["compose", { framework: "Compose", composeGenerationMode: "snippet" }],
  ["flutter", { framework: "Flutter", flutterGenerationMode: "snippet" }],
  ["swiftUI", { framework: "SwiftUI", swiftUIGenerationMode: "snippet" }],
]);

export function registerCodegen(userPluginSettings: PluginSettings) {
  figma.codegen.on(
    "generate",
    async ({ language, node }): Promise<CodegenResult[]> => {
      const target = targets.get(language);
      if (!target) return [];
      const settings = { ...userPluginSettings, ...target };
      const nodes = await nodesToJSON([node], settings);
      if (!nodes.length) return [];

      const { code, files, textStyles } = await renderSelection(
        nodes,
        settings,
      );
      const syntax =
        settings.framework === "Flutter"
          ? "PLAINTEXT"
          : settings.framework === "SwiftUI"
            ? "SWIFT"
            : settings.framework === "Compose"
              ? "KOTLIN"
              : "HTML";
      const blocks: CodegenResult[] = [
        {
          title: settings.framework === "SwiftUI" ? "SwiftUI" : "Code",
          code,
          language: syntax,
        },
      ];
      if (settings.framework === "Tailwind") {
        const colors = await retrieveGenericSolidUIColors(settings);
        blocks.push({
          title: "Tailwind Colors",
          code: colors
            .map(
              ({ hex, colorName, meta }) =>
                `${hex};${colorName && colorName !== hex ? ` // ${colorName}` : ""}${meta ? ` (${meta})` : ""}`,
            )
            .join("\n"),
          language: "JAVASCRIPT",
        });
      }
      for (const file of files)
        blocks.push({ title: file.name, code: file.code, language: syntax });
      blocks.push({ title: "Text Styles", code: textStyles, language: syntax });
      return blocks;
    },
  );
}
