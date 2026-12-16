import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { capabilities, convert, inspect, targets } from "@figma-to-code/core";
import { fetchDesign, exportAssets } from "./figma.js";

export async function start() {
  const server = new McpServer({ name: "figma-to-code", version: "0.1.0" });
  const url = z
    .string()
    .url()
    .describe("Figma frame link with node-id. Requires FIGMA_TOKEN.");
  const input = {
    url: url.optional(),
    nodes: z
      .union([
        z.record(z.string(), z.unknown()),
        z.array(z.record(z.string(), z.unknown())),
      ])
      .optional()
      .describe("Inline Figma REST JSON. Pass either nodes or url."),
  };
  async function read(args) {
    if (Boolean(args.nodes) === Boolean(args.url))
      throw Error("Provide exactly one of nodes or url");
    return args.nodes ?? fetchDesign(args.url);
  }
  function tool(name, description, inputSchema, run) {
    server.registerTool(
      name,
      { description, inputSchema, annotations: { readOnlyHint: true } },
      async (args) => {
        const data = await run(args);
        return {
          content: [{ type: "text", text: JSON.stringify(data) }],
          structuredContent: data,
        };
      },
    );
  }
  tool(
    "get_capabilities",
    "List formats, limits and input options.",
    {},
    () => capabilities,
  );
  tool(
    "inspect_design",
    "Get layer hierarchy, component IDs, assets and tokens.",
    input,
    async (args) => inspect(await read(args)),
  );
  tool(
    "extract_tokens",
    "Get observed colors, spacing and typography.",
    input,
    async (args) => inspect(await read(args)).tokens,
  );
  tool(
    "convert_design",
    "Generate code, companion files and diagnostics.",
    { ...input, target: z.enum(targets).optional() },
    async (args) => convert(await read(args), { target: args.target }),
  );
  tool(
    "export_assets",
    "Resolve original image fills to temporary URLs for this selection.",
    { url },
    (args) => exportAssets(args.url),
  );
  await server.connect(new StdioServerTransport());
}
