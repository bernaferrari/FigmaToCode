import { ManifestSnippet } from "../ManifestSnippet";
import { socialCard } from "../socialCard";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import architecture from "../../../../assets/readme-architecture.png";
import { FAQAccordion } from "../FAQAccordion";
import { ExternalArrowIcon, MarketingShell } from "../MarketingShell";
import {
  buttonClass,
  editorial,
  heroActions,
  sectionHeading,
  sectionKicker,
  sectionKickerInverse,
} from "../marketingStyles";
import { FIGMA_PLUGIN_URL, GITHUB_URL, getSiteUrl } from "../site";

const FIGMA_MANIFEST_DOCS_URL =
  "https://developers.figma.com/docs/plugins/manifest/";

const privacyFaqs = [
  {
    question: "Is Figma to Code suitable for enterprise and confidential work?",
    answer:
      "It is designed for restricted environments. There is no plugin backend, account, API token, telemetry, or allowed network domain. The conversion rules are public, and Figma enforces the network boundary. Your organization's normal plugin approval or allowlisting policy still applies.",
  },
  {
    question: "Can the plugin upload my design, even accidentally?",
    answer:
      'The plugin reads the layers you select so it can generate code, but the published manifest sets allowedDomains to "none". Figma blocks external requests made by the plugin, including requests added accidentally or by a future code path, unless the published manifest itself is changed.',
  },
  {
    question: "Does an enterprise still need to review or approve the plugin?",
    answer:
      "The plugin is protected by an enforceable technical boundary, not just a privacy promise. It declares no allowed network domains, so Figma blocks uploads, API calls, and telemetry. If your organization requires approval, reviewers can verify that boundary themselves in the public manifest and source. Your normal security, legal, and Figma admin policies still apply.",
  },
  {
    question: "Does the plugin operate a data processor or cloud service?",
    answer:
      "No service operated by this project receives or stores your selected design data. Conversion happens in Figma's plugin runtime and the result is returned to you there. Whether your organization requires additional documentation is a policy decision for your own security or legal team.",
  },
];

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: privacyFaqs.map((faq) => ({
    "@type": "Question",
    name: faq.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: faq.answer,
    },
  })),
};

export const metadata: Metadata = {
  title: "Private and offline-first Figma to code generation",
  description:
    "How Figma to Code keeps design conversion private: no plugin network access, no account, no telemetry, open-source conversion rules and local output.",
  alternates: { canonical: "/privacy" },
  openGraph: {
    title: "Private Figma to code generation",
    description:
      "No design upload, no external model and no account. Read the source-backed privacy architecture behind Figma to Code.",
    url: new URL("/privacy", getSiteUrl()),
    type: "article",
    images: [socialCard],
  },
};

export default function PrivacyPage() {
  return (
    <MarketingShell>
      <main id="main-content" className={editorial.page}>
        <nav className={editorial.breadcrumbs} aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span>Privacy</span>
        </nav>
        <article className={editorial.article}>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
          />
          <header className={editorial.hero}>
            <p className={sectionKicker}>Plugin privacy</p>
            <h1>
              Your layers stay <mark>in Figma.</mark>
            </h1>
            <p>
              Figma to Code converts your selection inside the plugin. You can
              preview the result, copy a snippet, or save a project without
              uploading your design to another service.
            </p>
            <div className={heroActions}>
              <a
                className={buttonClass("primary")}
                href={GITHUB_URL + "/blob/main/manifest.json"}
              >
                Read the manifest <ExternalArrowIcon />
              </a>
              <Link
                className={buttonClass("secondary")}
                href="#enterprise-security"
              >
                Team review
              </Link>
            </div>
          </header>
          <section
            className={editorial.privacyProof}
            aria-labelledby="proof-title"
          >
            <div>
              <p className={sectionKickerInverse}>manifest.json</p>
              <h2 className={sectionHeading} id="proof-title">
                No network access
              </h2>
              <p>
                The manifest sets <code>allowedDomains</code> to{" "}
                <code>["none"]</code>. Figma blocks the plugin from contacting
                external services, including analytics tools and AI models.
              </p>
            </div>
            <ManifestSnippet />
          </section>

          <section className="chapter">
            <p className={sectionKicker}>Data flow</p>
            <h2 className={sectionHeading} id="flow-title">
              From selection to source code
            </h2>
            <p className="lead">
              Every generator reads the same layer tree. Switching from HTML to
              SwiftUI changes how the plugin writes the code. Your selection
              stays in the same place.
            </p>
            <Image
              className="flow-image"
              src={architecture}
              sizes="(max-width: 1216px) 100vw, 1120px"
              alt="The plugin reads selected layers, resolves their layout and styles in memory, then generates code and warnings for the chosen framework."
            />
          </section>
          <section id="enterprise-security" className="split explanation">
            <div>
              <p className={sectionKicker}>For teams</p>
              <h2 className={sectionHeading}>What to check before approval</h2>
            </div>
            <div>
              <p>
                Review the plugin manifest and{" "}
                <a href={GITHUB_URL}>source code</a> against your organization’s
                plugin policy. The plugin runs without a separate account, API
                key, or backend.
              </p>
              <p>
                These limits apply to the plugin itself. Figma still has its own
                network connections, and your team controls where exported code
                and assets go.
              </p>
              <a className="more" href={FIGMA_MANIFEST_DOCS_URL}>
                Read Figma’s manifest docs <ExternalArrowIcon />
              </a>
            </div>
          </section>
          <section
            className="chapter split ruled"
            aria-labelledby="privacy-faq-title"
          >
            <div>
              <p className={sectionKicker}>Privacy FAQ</p>
              <h2 className={sectionHeading} id="privacy-faq-title">
                Common questions
              </h2>
            </div>
            <FAQAccordion items={privacyFaqs} />
          </section>
          <section className={editorial.cta}>
            <div>
              <p className={sectionKicker}>Free and open source</p>
              <h2>Try it on your own layers.</h2>
            </div>
            <a className={buttonClass("inverse")} href={FIGMA_PLUGIN_URL}>
              Open in Figma <ExternalArrowIcon />
            </a>
          </section>
        </article>
      </main>
    </MarketingShell>
  );
}
