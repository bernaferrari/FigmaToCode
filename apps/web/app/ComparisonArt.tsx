const drawings = {
  anima: (
    <>
      <rect x="6" y="13" width="55" height="40" rx="4" fill="#1c1b18" />
      <rect x="6" y="9" width="55" height="40" rx="4" fill="#fff9ec" />
      <path d="M6 20h55M13 15h1m5 0h1m5 0h1M14 29h18M14 36h10" />
      <path
        d="M52 17Q54 33 70 36Q54 39 52 55Q49 39 33 36Q49 33 52 17Z"
        fill="#ff623a"
      />
    </>
  ),
  locofy: (
    <>
      <path d="M4 39 35 24 66 39 35 55Z" fill="#1c1b18" />
      <path d="M4 34 35 19 66 34 35 50Z" fill="#8cb5ff" />
      <path d="M4 24 35 9 66 24 35 40Z" fill="#fff9ec" />
      <path d="M4 17 35 3 66 17 35 32Z" fill="#ffcd39" />
      <path d="m20 17 15-7 15 7-15 7Z" fill="#fff9ec" />
    </>
  ),
  "builder-visual-copilot": (
    <>
      <path fill="#1c1b18" d="M10 16h52v38H10z" />
      <path fill="#fff9ec" d="M6 12h52v38H6z" />
      <path d="m24 24-8 7 8 7m16-14 8 7-8 7m-5-17-6 20" strokeWidth="3" />
      <path fill="#b697ff" d="m49 4 20 14-10 1-3 10Z" />
    </>
  ),
  "figma-code-connect": (
    <>
      <path d="M21 15h30v29H21" fill="none" strokeDasharray="4 5" />
      <rect x="5" y="5" width="23" height="23" rx="5" fill="#1c1b18" />
      <rect x="5" y="2" width="23" height="23" rx="5" fill="#43d99e" />
      <circle cx="51" cy="42" r="14" fill="#1c1b18" />
      <circle cx="51" cy="39" r="14" fill="#fff9ec" />
      <path d="m45 39 4 4 8-9" fill="none" />
      <path d="M11 39h10v10H11z" fill="#ff623a" />
    </>
  ),
};
export type ComparisonSlug = keyof typeof drawings;
export function ComparisonArt({ slug }: { slug: ComparisonSlug }) {
  return (
    <svg
      width="72"
      height="58"
      viewBox="0 0 72 58"
      aria-hidden="true"
      stroke="#1c1b18"
      strokeWidth="2.4"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {drawings[slug]}
    </svg>
  );
}
