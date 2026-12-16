# Figma to Code for agents

Clone https://github.com/bernaferrari/FigmaToCode and run these commands from the root using Node 24 and pnpm 11.

```sh
pnpm install
pnpm --filter @figma-to-code/core build
node packages/cli/src/cli.js convert apps/web/public/agents/sample.json --json
```

## Inputs

In the plugin, open About and copy the selection JSON into design.json. You can also pass one REST layer, an array of layers, a JSON_REST_V1 document wrapper, or a GET file nodes response. Select frames with absoluteBoundingBox. Use geometry=paths for local sizes and vector paths. A full page or file is too broad. For responsive variants pass an array of sibling frames named Card @ 360 and Card @ 768.

Copy for AI gives your assistant generated code, settings, companion files, palette and warnings. Paste it directly into your assistant. It is already converted.

For Tailwind v4 snippets, check `settings.tailwindSpacing` in the plugin output. Advanced Tailwind settings accepts a positive `--spacing` such as `0.5rem` or `8px`. A blank field uses `0.25rem`. Match the theme and root font size when copying classes. Downloaded projects include the override. The CLI and SDK use the default spacing.

## CLI

Use node packages/cli/src/cli.js in place of ftc from a checkout. Use - for stdin. The default target is react-tailwind. Plain output writes source to stdout and warnings to stderr. Use --json for companion files, tokens, asset references, layer hierarchy and warnings.

```sh
ftc capabilities
ftc inspect design.json
ftc tokens design.json
ftc convert design.json --target swiftui --json
ftc convert - --target react-tailwind < design.json
ftc docs responsive
ftc assets "$FIGMA_FRAME_URL"
```

For frame links set FIGMA_TOKEN in the local process environment with Figma file read access. Only link operations contact api.figma.com. The assets command returns temporary URLs for the selected original image fills. Verify crops, overlays and effects. Code uses image placeholders. Keep credentials and signed URLs out of logs and commits.

## SDK

```js
import { inspect, convert, targets } from "@figma-to-code/core";
const { tokens } = inspect(nodes);
const { code, files, diagnostics } = await convert(nodes, {
  target: "flutter",
});
```

## MCP and skill

Run ftc mcp over stdio. Configure your client to execute node with the absolute path to packages/cli/src/cli.js and mcp as separate arguments. See /docs/agents for client setup. Copy the figma-to-code directory containing SKILL.md to .agents/skills/ or .claude/skills/ in your destination project.

- get_capabilities takes no arguments.
- inspect_design and extract_tokens take either nodes or url.
- convert_design takes the same input plus an optional target.
- export_assets takes a Figma frame url and returns temporary image fill URLs.

## HTTP

Run ftc serve --port 8787 for a loopback server. The Next.js site provides identical routes. HTTP uploads JSON to the chosen host. Use local conversion for confidential designs. Never send a Figma token to the conversion API.

```sh
curl http://127.0.0.1:8787/api/v1/capabilities
node -e 'console.log(JSON.stringify({nodes:require("./apps/web/public/agents/sample.json"),target:"html"}))' |
  curl --json @- http://127.0.0.1:8787/api/v1/convert
```

POST /api/v1/inspect takes the same body and skips generation. See /agents/schema.json for definitions. Limits are 2 MiB per HTTP request, 4,000 layers and 100 levels. Invalid input returns 400, oversized bodies 413 and wrong content types 415.

## Fidelity

Review diagnostics, fonts, line breaks, rotations, grid tracks and vector paths. REST conversion uses resolved paint colors. Plugin variable names, live image rendering and rich paragraph formatting may differ. Reuse existing components and add semantics, keyboard interaction, state and behavior before shipping.
