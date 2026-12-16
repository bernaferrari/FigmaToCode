import Link from "next/link";
import { MarketingShell } from "../../MarketingShell";
import { editorial } from "../../marketingStyles";
import { GITHUB_URL } from "../../site";
import { convert, targets } from "../../../../../packages/core/src/index";
import sample from "../../../public/agents/sample.json";
import { Examples } from "./Examples";
export const metadata = {
  title: "Figma to Code for agents",
  description:
    "Convert Figma REST JSON from a CLI, MCP client, TypeScript project or HTTP service.",
  alternates: { canonical: "/docs/agents" },
};
export default async function Agents() {
  const outputs = Object.fromEntries(
    await Promise.all(
      targets.map(async (target) => [
        target,
        (await convert(sample, { target })).code,
      ]),
    ),
  );
  return (
    <MarketingShell>
      <main id="main-content" className={editorial.page}>
        <nav className="crumbs">
          <Link href="/">Home</Link> / For agents
        </nav>
        <article className="guide-body">
          <header className="guide-hero">
            <p className="eyebrow">Developer tools</p>
            <h1>
              From Figma to <mark>your agent.</mark>
            </h1>
            <p>
              Use Copy for AI in the plugin, or convert a saved selection with
              the CLI, SDK or MCP server. Local JSON stays on your machine. The
              HTTP API sends your selection to the server you choose.
            </p>
            <div className="actions">
              <a className="site-button primary" href={GITHUB_URL}>
                Get the source
              </a>
              <Link
                prefetch={false}
                className="site-button secondary"
                href="/agents/guide.md"
              >
                API guide
              </Link>
              <Link
                prefetch={false}
                className="site-button secondary"
                href="/agents/figma-to-code/SKILL.md"
              >
                Agent skill
              </Link>
            </div>
          </header>
          <Examples outputs={outputs} />
        </article>
      </main>
    </MarketingShell>
  );
}
