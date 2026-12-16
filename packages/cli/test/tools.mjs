import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import sample from "../../../apps/web/public/agents/sample.json" with { type: "json" };
import { exportAssets } from "../src/figma.js";
test("CLI stdin and MCP stdio agree", async () => {
  const cli = JSON.parse(
    execFileSync(process.execPath, ["src/cli.js", "convert", "-", "--json"], {
      input: JSON.stringify(sample),
    }),
  );
  const client = new Client({ name: "test", version: "1" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["src/cli.js", "mcp"],
      }),
    );
    assert.equal((await client.listTools()).tools.length, 5);
    const call = (name, args) => client.callTool({ name, arguments: args });
    assert.deepEqual(
      (await call("convert_design", { nodes: sample })).structuredContent,
      cli,
    );
    assert.equal((await call("inspect_design", {})).isError, true);
    assert.deepEqual(
      (await call("extract_tokens", { nodes: sample })).structuredContent,
      cli.tokens,
    );
    assert.ok(
      (await call("get_capabilities", {})).structuredContent.targets.includes(
        "compose",
      ),
    );
  } finally {
    await client.close();
  }
});
test("only selected fills are returned", async (t) => {
  const old = process.env.FIGMA_TOKEN;
  process.env.FIGMA_TOKEN = "test";
  t.after(() => {
    if (old === undefined) delete process.env.FIGMA_TOKEN;
    else process.env.FIGMA_TOKEN = old;
  });
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(url, /^https:\/\/api.figma.com\/v1\/files\/abc\//);
    return Response.json(
      url.endsWith("/images")
        ? { meta: { images: { a: "url", b: "unrelated" } } }
        : {
            nodes: {
              "1:2": {
                document: {
                  ...sample.children[0],
                  fills: [{ type: "IMAGE", imageRef: "a" }],
                },
              },
            },
          },
    );
  });
  assert.deepEqual(
    (await exportAssets("https://www.figma.com/design/abc/title?node-id=1-2"))
      .assets,
    [{ nodeId: "1:2", imageRef: "a", url: "url" }],
  );
});
