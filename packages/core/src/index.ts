import { defaultPluginSettings } from "types/src/defaultSettings";
import type { PluginSettings } from "types";
import { renderSelection } from "backend/src/common/retrieveUI/convertToCode";
import { readRest } from "backend/src/altNodes/rest";

const formats = {
  html: { framework: "HTML" },
  react: { framework: "HTML", htmlGenerationMode: "jsx" },
  svelte: { framework: "HTML", htmlGenerationMode: "svelte" },
  "styled-components": {
    framework: "HTML",
    htmlGenerationMode: "styled-components",
  },
  tailwind: { framework: "Tailwind", tailwindGenerationMode: "html" },
  "react-tailwind": { framework: "Tailwind" },
  twig: { framework: "Tailwind", tailwindGenerationMode: "twig" },
  flutter: { framework: "Flutter" },
  swiftui: { framework: "SwiftUI" },
  compose: { framework: "Compose" },
} satisfies Record<string, Partial<PluginSettings>>;
export type Target = keyof typeof formats;
export const targets = Object.keys(formats) as Target[];
export function inspect(input: unknown) {
  return readRest(input).info;
}
export type Conversion = ReturnType<typeof inspect> & {
  target: Target;
  code: string;
  textStyles: string;
  files: { name: string; code: string }[];
  project?:
    | { kind: "compose" | "styled-components"; entry: string }
    | {
        kind: "flutter";
        dependencies: { material: boolean; grid: boolean; launcher: boolean };
      };
};
export async function convert(
  input: unknown,
  { target = "react-tailwind" }: { target?: Target } = {},
): Promise<Conversion> {
  if (!Object.hasOwn(formats, target))
    throw Error("Choose a target from " + targets.join(", "));
  const { nodes, info } = readRest(input);
  const result = await renderSelection(nodes, {
    ...defaultPluginSettings,
    ...formats[target],
    useColorVariables: false,
    roundTailwindColors: false,
    roundTailwindValues: false,
  });
  return {
    target,
    ...info,
    ...result,
    diagnostics: [...info.diagnostics, ...result.diagnostics],
  };
}

export const capabilities = {
  targets,
  defaultTarget: "react-tailwind",
  maxLayers: 4000,
  maxDepth: 100,
  maxRequestBytes: 2 * 1024 * 1024,
  inputs: [
    "REST node",
    "node array",
    "JSON_REST_V1 export",
    "GET file nodes response",
  ],
  limitations: [
    "Image fills use placeholders. Resolve imageRef using the Figma image fills endpoint.",
    "Verify grid tracks, variable bindings, mixed text and vector geometry against the original.",
  ],
};

export async function handleRequest(request: Request): Promise<Response> {
  const respond = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const path = new URL(request.url).pathname;
  if (path === "/api/v1/capabilities" && request.method === "GET")
    return respond(capabilities);
  if (path !== "/api/v1/convert" && path !== "/api/v1/inspect")
    return respond({ error: "Unknown route" }, 404);
  if (request.method !== "POST") return respond({ error: "Use POST" }, 405);
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    return respond({ error: "Send application/json" }, 415);
  const reader = request.body?.getReader();
  if (!reader) return respond({ error: "Missing body" }, 400);
  try {
    let bytes = 0,
      text = "";
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > capabilities.maxRequestBytes) {
        await reader.cancel();
        return respond({ error: "Maximum 2 MiB" }, 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    if (
      !body?.nodes ||
      (body.target !== undefined && !targets.includes(body.target))
    )
      return respond(
        { error: "Supply nodes and a supported target", targets },
        400,
      );
    const result = path.endsWith("inspect")
      ? inspect(body.nodes)
      : await convert(body.nodes, { target: body.target });
    return respond(result);
  } catch {
    return respond(
      {
        error:
          "Invalid selection. Send visible REST layers with absoluteBoundingBox, up to 4,000 layers and 100 levels.",
      },
      400,
    );
  }
}
