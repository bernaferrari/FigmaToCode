import { ComparisonArt } from "./ComparisonArt";
import { ManifestSnippet } from "./ManifestSnippet";
import Link from "next/link";
import { FAQAccordion } from "./FAQAccordion";
import PreviewLab from "./PreviewLab";
import { comparisons } from "./comparisons";
import { ExternalArrowIcon, MarketingShell } from "./MarketingShell";
import { ArrowDown, ArrowRight, Check, Wrench } from "lucide-react";
import { Wordmark } from "plugin-ui/src/components/Wordmark";
import { SectionLink } from "./SectionLink";
import {
  FIGMA_PLUGIN_URL,
  GITHUB_URL,
  SITE_DESCRIPTION,
  SITE_NAME,
  getSiteUrl,
} from "./site";

const faqs = [
  {
    question: "Is Figma to Code really free?",
    answer:
      "Yes. Generate as much code as you like, with no account or usage limits. The source is available on GitHub under the GPL-3.0 license.",
  },
  {
    question: "Does the plugin upload my Figma designs?",
    answer:
      "No. The plugin manifest explicitly allows no network domains and requests no permissions. Conversion happens inside Figma's plugin sandbox and the generated code is returned to you there.",
  },
  {
    question: "Does it work without Dev Mode?",
    answer:
      "Yes. Run it as a regular plugin in Figma Design, or select it as a code generator in Dev Mode. The manifest supports both editor surfaces.",
  },
  {
    question: "Can it sync with an existing codebase?",
    answer:
      "No. The plugin cannot connect to or inspect a repository, import an application back into Figma, keep generated files synchronized, or push later Figma edits into existing components. Copy the result into your project and connect it to your components.",
  },
  {
    question: "Is the generated code production ready?",
    answer:
      "Use it as a starting point. It can preserve useful layout, styling, colors and typography, but a Figma file does not contain your application state, business rules, accessibility intent or backend behavior.",
  },
  {
    question: "Why doesn't it use AI?",
    answer:
      "The plugin reads the layout and style values already in your file. TypeScript rules translate them into code inside Figma, so there’s no model to call or prompt to write.",
  },
  {
    question: "Which frameworks are supported?",
    answer:
      "Web output includes HTML, React JSX, Svelte, styled-components and Tailwind. Native output includes Flutter, SwiftUI, and Jetpack Compose. Tailwind can generate HTML, JSX or Twig templates.",
  },
];

const softwareSchema = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_NAME,
  description: SITE_DESCRIPTION,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Figma",
  url: getSiteUrl().toString(),
  downloadUrl: FIGMA_PLUGIN_URL,
  codeRepository: GITHUB_URL,
  isAccessibleForFree: true,
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
  featureList: [
    "HTML, React JSX, Svelte and styled-components generation",
    "Tailwind CSS generation",
    "Flutter generation",
    "Jetpack Compose generation",
    "SwiftUI generation",
    "Figma Design and Dev Mode support",
    "No plugin network access",
    "Open-source code",
  ],
};

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((faq) => ({
    "@type": "Question",
    name: faq.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: faq.answer,
    },
  })),
};

const outputs = [
  [
    "HTML",
    "HTML, React JSX, Svelte, styled-components",
    "Static HTML, Vite, Next.js, Svelte, styled-components",
  ],
  [
    "Tailwind CSS",
    "HTML, React JSX, Twig · v3 or v4",
    "Static HTML, Vite, Next.js, Twig",
  ],
  [
    "Flutter",
    "Snippet, widget, full app",
    "Dart source, pubspec.yaml and assets",
  ],
  [
    "SwiftUI",
    "Snippet, View struct, preview",
    "Xcode project and asset catalog",
  ],
  [
    "Jetpack Compose",
    "Snippet, composable, full screen",
    "Android Gradle project and drawables",
  ],
];

function InstallLink() {
  return (
    <a
      className="site-button primary"
      href={FIGMA_PLUGIN_URL}
      target="_blank"
      rel="noreferrer"
    >
      <svg width="16" height="24" viewBox="0 0 16 24" aria-hidden="true">
        <path fill="#f24e1e" d="M8 0H4a4 4 0 0 0 0 8h4Z" />
        <path fill="#ff7262" d="M8 0h4a4 4 0 0 1 0 8H8Z" />
        <path fill="#a259ff" d="M8 8H4a4 4 0 0 0 0 8h4Z" />
        <circle cx="12" cy="12" r="4" fill="#1abcfe" />
        <path fill="#0acf83" d="M8 16H4a4 4 0 1 0 4 4Z" />
      </svg>
      Install free plugin <ExternalArrowIcon />
    </a>
  );
}

export default function Web() {
  return (
    <MarketingShell>
      <main id="main-content">
        <div className="canvas">
          <section className="intro wrap" aria-labelledby="hero-title">
            <h1 id="hero-title">
              <span className="sr-only">Figma to Code</span>
              <Wordmark />
            </h1>
            <p>
              Turn selected layers into editable code for web and mobile. <br />
              Free, open source, and entirely inside Figma.
            </p>
            <div className="actions">
              <InstallLink />
              <SectionLink className="site-button secondary" section="preview">
                Try the demo <ArrowDown size={18} />
              </SectionLink>
            </div>
          </section>
          <div className="wrap">
            <PreviewLab />
          </div>
        </div>

        <section
          className="wrap chapter"
          id="outputs"
          aria-labelledby="outputs-title"
        >
          <p className="eyebrow">Output formats</p>
          <h2 className="display" id="outputs-title">
            One selection, five generators.
          </h2>
          <p className="lead">
            Copy a snippet into your app or download a starter project with
            local assets.
          </p>
          <div className="formats">
            <div aria-hidden="true">
              <span>Target</span>
              <span>Copy code</span>
              <span>Download project</span>
            </div>
            {outputs.map(([name, copy, download], i) => (
              <div key={name}>
                <h3>
                  <span
                    aria-hidden="true"
                    className={"format-icon mark-" + i}
                  />
                  {name}
                </h3>
                <p>
                  <b>Copy code</b>
                  {copy}
                </p>
                <p>
                  <b>Download project</b>
                  {download}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section
          className="wrap privacy-proof"
          id="privacy"
          aria-labelledby="privacy-title"
        >
          <div>
            <p className="eyebrow inverse">Privacy</p>
            <h2 className="display" id="privacy-title">
              Your layers stay in Figma.
            </h2>
            <p>
              The plugin reads your selection and generates code locally. Its
              manifest allows zero network domains, so there’s no design upload,
              API key, or separate account.
            </p>
            <Link className="more" href="/privacy">
              How privacy works <ArrowRight size={18} />
            </Link>
          </div>
          <ManifestSnippet />
        </section>

        <section
          className="wrap chapter split"
          id="limitations"
          aria-labelledby="limits-title"
        >
          <div>
            <p className="eyebrow">Design to development</p>
            <h2 className="display" id="limits-title">
              What comes across?
            </h2>
            <p className="lead">
              Start with a component or frame. Check the preview, review any
              warnings, and test the result on your target device.
            </p>
          </div>
          <div className="scope">
            <h3>
              <Check />
              Handled by the plugin
            </h3>
            <p>
              Auto Layout, grids, typography, supported effects, images, and
              vectors. Name frames like <code>Catalog @ 360</code> and{" "}
              <code>Catalog @ 768</code> to switch layouts as the container
              grows.
            </p>
            <h3>
              <Wrench />
              Your part
            </h3>
            <p>
              Connect data and navigation, add accessible controls, and check
              fonts, line breaks, and clipping. The plugin can’t read your
              repository or keep edits in sync.
            </p>
            <a className="more" href={GITHUB_URL + "/blob/main/KNOWN_GAPS.md"}>
              See supported features and gaps <ExternalArrowIcon />
            </a>
          </div>
        </section>

        <section
          className="wrap comparison-index"
          id="compare"
          aria-labelledby="compare-title"
        >
          <p className="eyebrow">Comparison guides</p>
          <h2 className="display" id="compare-title">
            Figma to Code vs. the alternatives
          </h2>
          <div className="guide-list">
            {comparisons.map((c) => (
              <Link key={c.slug} href={"/compare/" + c.slug}>
                <ComparisonArt slug={c.slug} />
                <h3>
                  <span className="sr-only">Figma to Code vs. </span>
                  {c.shortName}
                  <ArrowRight size={19} aria-hidden="true" />
                </h3>
                <p>{c.cardSummary}</p>
              </Link>
            ))}
          </div>
        </section>
        <section
          className="wrap chapter split"
          id="faq"
          aria-labelledby="faq-title"
        >
          <div>
            <p className="eyebrow">FAQ</p>
            <h2 className="display" id="faq-title">
              Common questions
            </h2>
            <a className="more" href={GITHUB_URL + "/issues"}>
              Ask on GitHub <ExternalArrowIcon />
            </a>
          </div>
          <FAQAccordion items={faqs} openFirst />
        </section>
        <section className="wrap closing" aria-label="Install Figma to Code">
          <div>
            <p className="eyebrow">Figma Design + Dev Mode</p>
            <h2>Try it on your own layers.</h2>
          </div>
          <InstallLink />
        </section>
      </main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
    </MarketingShell>
  );
}
