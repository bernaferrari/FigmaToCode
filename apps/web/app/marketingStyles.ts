export const sectionKicker = "eyebrow";
export const sectionKickerInverse = "eyebrow inverse";
export const sectionHeading = "display";
export const heroActions = "actions";
export const arrowMotion = "link-arrow";

export function buttonClass(
  variant: "primary" | "secondary" | "inverse" | "darkGhost",
) {
  return "site-button " + variant;
}

export const editorial = {
  page: "wrap guide",
  breadcrumbs: "crumbs",
  article: "guide-body",
  hero: "guide-hero",
  ruledSection: "guide-section",
  verdict: "verdict",
  heading: "guide-heading",
  tableWrap: "table-wrap",
  table: "comparison-table",
  explanation: "split explanation",
  sourceNote: "source-note",
  next: "split next-guides",
  cta: "closing",
  privacyProof: "privacy-proof",
} as const;
