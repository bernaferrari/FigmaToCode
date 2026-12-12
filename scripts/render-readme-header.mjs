// Run node scripts/render-readme-header.mjs to render the project graphics.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(
  new URL("../apps/plugin/package.json", import.meta.url),
);
const { chromium } = require("playwright-core");
const browser = await chromium.launch();
try {
  for (const [name, scale] of [
    ["readme-header", 2],
    ["social-card", 1],
    ["social-frameworks", 1],
    ["readme-output", 2],
    ["readme-responsive", 2],
    ["readme-architecture", 2],
    ["readme-generators", 2],
    ["readme-internals", 2],
  ]) {
    const svg = new URL(`../assets/${name}.svg`, import.meta.url);
    const page = await browser.newPage({
      deviceScaleFactor: scale,
      viewport: { width: 1280, height: 720 },
    });
    await page.goto(svg.href);
    const clipped = await page.locator("svg").evaluate(async (root) => {
      await document.fonts.ready;
      const bounds = root.getBoundingClientRect();
      return [...root.querySelectorAll("text, use")].find((element) => {
        if (element.closest("defs")) return false;
        const box = element.getBoundingClientRect();
        return (
          box.left < bounds.left ||
          box.top < bounds.top ||
          box.right > bounds.right ||
          box.bottom > bounds.bottom
        );
      })?.outerHTML;
    });
    if (clipped) throw new Error(`${name} clips ${clipped}`);
    await page.locator("svg").screenshot({
      path: fileURLToPath(new URL(`${name}.png`, svg)),
    });
    await page.close();
  }
} finally {
  await browser.close();
}
