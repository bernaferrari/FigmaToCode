#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFile } from "node:fs/promises";
import { text } from "node:stream/consumers";
import { createServer } from "node:http";
import {
  capabilities,
  convert,
  inspect,
  handleRequest,
  targets,
} from "@figma-to-code/core";
import { fetchDesign, exportAssets } from "./figma.js";

const help = `ftc convert <file.json | - | figma-url> [--target react-tailwind] [--json]
ftc inspect <input> | tokens <input> | assets <figma-url>
ftc capabilities | docs [responsive] | mcp | serve [--port 8787]
Targets: ${targets.join(", ")}
Use FIGMA_TOKEN for links. JSON files and stdin work offline.`;

async function main() {
  const {
    values,
    positionals: [command, input, ...rest],
  } = parseArgs({
    allowPositionals: true,
    options: {
      target: { type: "string" },
      json: { type: "boolean" },
      port: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || !command) return console.log(help);
  if (rest.length) throw Error(help);
  if (command === "docs")
    return console.log(
      input === "responsive"
        ? "Pass an array of frames named Card @ 360 and Card @ 768. Layouts switch at parent widths."
        : help,
    );
  if (command === "mcp") return (await import("./mcp.js")).start();
  if (command === "serve") {
    const port = Number(values.port ?? 8787);
    return createServer(async (req, res) => {
      try {
        const request = new Request("http://localhost" + req.url, {
          method: req.method,
          headers: req.headers,
          ...(!["GET", "HEAD"].includes(req.method) && {
            body: req,
            duplex: "half",
          }),
        });
        const response = await handleRequest(request);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(new Uint8Array(await response.arrayBuffer()));
      } catch {
        res.writeHead(400).end();
      }
    }).listen(port, "127.0.0.1", function () {
      console.error(
        "Listening on http://127.0.0.1:" + this.address().port + "/api/v1",
      );
    });
  }
  const print = (value) => console.log(JSON.stringify(value, null, 2));
  if (command === "capabilities") return print(capabilities);
  if (!input || !["convert", "inspect", "tokens", "assets"].includes(command))
    throw Error(help);
  if (command === "assets") return print(await exportAssets(input));
  const nodes = input.startsWith("https://")
    ? await fetchDesign(input)
    : JSON.parse(
        input === "-"
          ? await text(process.stdin)
          : await readFile(input, "utf8"),
      );
  if (command === "inspect") return print(inspect(nodes));
  if (command === "tokens") return print(inspect(nodes).tokens);
  const result = await convert(nodes, { target: values.target });
  if (values.json) return print(result);
  for (const warning of result.diagnostics) console.error(warning);
  if (result.files.length)
    console.error("Use --json to include companion files");
  console.log(result.code);
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
