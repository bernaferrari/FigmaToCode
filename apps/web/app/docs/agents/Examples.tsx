"use client";
import { useState } from "react";
import sample from "../../../public/agents/sample.json";
import styles from "./agents.module.css";

const setup = {
  Codex:
    'codex mcp add figma-to-code -- node "$PWD/packages/cli/src/cli.js" mcp',
  "Claude Code":
    'claude mcp add --transport stdio figma-to-code -- node "$PWD/packages/cli/src/cli.js" mcp',
  Cursor: JSON.stringify(
    {
      mcpServers: {
        "figma-to-code": {
          command: "node",
          args: [
            "/absolute/path/to/FigmaToCode/packages/cli/src/cli.js",
            "mcp",
          ],
        },
      },
    },
    null,
    2,
  ),
};
function Snippet({ value }: { value: string }) {
  const [status, setStatus] = useState("Copy");
  return (
    <div className={styles.snippet}>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setStatus("Copied");
          } catch {
            setStatus("Select text to copy");
          }
          setTimeout(() => setStatus("Copy"), 1800);
        }}
      >
        {status}
      </button>
      <pre>
        <code>{value}</code>
      </pre>
    </div>
  );
}
export function Examples({ outputs }: { outputs: Record<string, string> }) {
  const [target, setTarget] = useState("react-tailwind");
  const [client, setClient] = useState<keyof typeof setup>("Codex");
  return (
    <div className={styles.examples}>
      <h2>One frame, ten formats</h2>
      <p>
        Two layers sit 8 pixels apart. Change the format to see how each
        generator handles the gap.
      </p>
      <div className={styles.row}>
        <span className={styles.dot} />
        Available
      </div>
      <details>
        <summary>View the REST input</summary>
        <Snippet value={JSON.stringify(sample, null, 2)} />
      </details>
      <label>
        Output{" "}
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          {Object.keys(outputs).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <Snippet key={target} value={outputs[target]} />
      <h2>Run locally</h2>
      <p>
        From a checkout with Node 24 and pnpm 11, build the SDK once. This
        example reads a local file and needs no Figma account.
      </p>
      <Snippet
        value={
          "pnpm install\npnpm --filter @figma-to-code/core build\nnode packages/cli/src/cli.js convert apps/web/public/agents/sample.json --target " +
          target +
          " --json"
        }
      />
      <h2>Connect an agent</h2>
      <label>
        Client{" "}
        <select
          value={client}
          onChange={(e) => setClient(e.target.value as keyof typeof setup)}
        >
          {Object.keys(setup).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <p>
        {client === "Cursor"
          ? "Replace the path and merge this entry into .cursor/mcp.json."
          : "Run this command from the repository root after building the SDK."}
      </p>
      <Snippet key={client} value={setup[client]} />
      <p>
        Ask your agent to inspect the sample, convert it to {target}, reuse your
        project’s components and check the result at two widths.
      </p>
    </div>
  );
}
