import type { PluginSettings } from "types";
import { renderSelection } from "backend";
import { nodesToJSON } from "backend/src/altNodes/jsonNodeConversion";
import { collectLayerSolidColors } from "backend/src/common/retrieveUI/retrieveColors";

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
  figma.codegen.on("generate", async ({ language, node }) => {
    try {
      return await generateCodegen(language, node, userPluginSettings);
    } catch (error) {
      return [
        {
          title: "Conversion failed",
          language: "PLAINTEXT",
          code: error instanceof Error ? error.message : String(error),
        },
      ];
    }
  });
}

async function generateCodegen(
  language: string,
  node: SceneNode,
  userPluginSettings: PluginSettings,
): Promise<CodegenResult[]> {
  const target = targets.get(language);
  if (!target) return [];
  const settings = { ...userPluginSettings, ...target };
  const nodes = await nodesToJSON([node], settings);
  if (!nodes.length) return [];

  const { code, files, textStyles, diagnostics } = await renderSelection(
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
  const blocks: CodegenResult[] = code.trim()
    ? [
        {
          title: settings.framework === "SwiftUI" ? "SwiftUI" : "Code",
          code,
          language: syntax,
        },
      ]
    : [];
  if (diagnostics.length)
    blocks.push({
      title: "Conversion warnings",
      code: diagnostics.join("\n"),
      language: "PLAINTEXT",
    });
  if (settings.framework === "Tailwind") {
    const colors = collectLayerSolidColors(nodes, settings);
    if (colors.length)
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
  if (textStyles.trim())
    blocks.push({ title: "Text Styles", code: textStyles, language: syntax });
  return blocks;
}
