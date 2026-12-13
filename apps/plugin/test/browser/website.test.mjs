import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright-core";

test(
  "the website supports mobile navigation, theme, and demo output",
  { timeout: 60_000 },
  async (t) => {
    const web = new URL("../../../web/", import.meta.url);
    const server = spawn(
      process.execPath,
      [
        fileURLToPath(new URL("node_modules/next/dist/bin/next", web)),
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        "0",
      ],
      { cwd: web, stdio: ["ignore", "pipe", "pipe"] },
    );
    t.after(async () => {
      if (server.exitCode === null && server.signalCode === null) {
        const exited = once(server, "exit");
        server.kill();
        await exited;
      }
    });
    const base = await new Promise((resolve, reject) => {
      let output = "";
      const read = (chunk) => {
        output += chunk;
        const url = output.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
        if (url && output.includes("Ready")) resolve(url);
      };
      server.stdout.on("data", read);
      server.stderr.on("data", read);
      server.once("error", reject);
      server.once("exit", () => reject(new Error(output)));
    });
    const browser = await chromium.launch({
      channel: process.env.CHROME_CHANNEL || undefined,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 320, height: 730 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      320,
    );
    const menu = page.locator("header nav details").filter({ hasText: "Menu" });
    await menu.getByText("Menu", { exact: true }).click();
    await menu.getByRole("link", { name: "Outputs" }).click();
    await page.waitForURL("**/#outputs");
    assert.equal(await menu.getAttribute("open"), null);

    await page.getByLabel("Color theme", { exact: true }).click();
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await page.locator("html.dark").waitFor({ state: "attached" });
    const demo = page.getByRole("region", {
      name: "Interactive conversion example",
    });
    await demo
      .frameLocator('iframe[title="Design reference rendered in HTML"]')
      .getByText("Bloom")
      .waitFor();
    const source = demo.locator('[data-slot="code-source"]');
    const chip = source.locator(".color-chip").first();
    assert.equal(
      await chip.evaluate((node) => node.style.backgroundColor),
      "rgb(255, 232, 166)",
    );
    assert.equal(
      await source.evaluate((node) => node.scrollHeight),
      await source.evaluate((node) => node.clientHeight),
    );
    const expandCode = demo.getByRole("button", { name: "Show more code" });
    await expandCode.click();
    await demo.locator("pre code").filter({ hasText: "Bloom" }).waitFor();
    const frame = await demo.locator("iframe").elementHandle();
    const documentBefore = await frame.getAttribute("srcdoc");
    for (const name of ["Compose", "About"]) {
      const box = await demo
        .getByRole("tab", { name, exact: true })
        .boundingBox();
      assert.equal(box.width, box.height);
    }
    await demo.getByRole("tab", { name: "Flutter" }).click();
    await source.locator("code").filter({ hasText: "Container(" }).waitFor();
    assert.ok(await frame.evaluate((node) => node.isConnected));
    assert.equal(await frame.getAttribute("srcdoc"), documentBefore);
    await expandCode.click();
    assert.equal(
      await chip.evaluate((node) => node.style.backgroundColor),
      "rgb(255, 232, 166)",
    );
    await demo.getByRole("tab", { name: "HTML", exact: true }).click();
    await demo.getByLabel("Sample layer").selectOption("icon");
    await demo
      .frameLocator('iframe[title="Design reference rendered in HTML"]')
      .locator("svg")
      .waitFor();
    await demo.getByRole("button", { name: "Expand Styling Options" }).click();
    assert.equal(
      await demo
        .getByRole("button", { name: "Embed Vectors", exact: true })
        .getAttribute("aria-pressed"),
      "false",
    );
    const vectors = demo.getByRole("button", {
      name: "Embed Vectors",
      exact: true,
    });
    const options = demo.getByRole("button", {
      name: "Collapse Styling Options",
    });
    const enabledBefore = await options.textContent();
    await vectors.click();
    assert.equal(await vectors.getAttribute("aria-pressed"), "true");
    assert.notEqual(await options.textContent(), enabledBefore);
    await vectors.click();
    assert.equal(await options.textContent(), enabledBefore);
    await demo.getByRole("tab", { name: "Tailwind", exact: true }).click();
    const version = demo.getByRole("group", { name: "Version" });
    assert.equal(await version.isVisible(), false);
    await demo.getByText("Advanced Tailwind settings", { exact: true }).click();
    assert.equal(
      await version
        .getByRole("button", { name: "v4" })
        .getAttribute("aria-pressed"),
      "true",
    );
    await version.getByRole("button", { name: "v3" }).click();
    assert.ok(
      await version.evaluate(
        (node) =>
          node.getBoundingClientRect().right <=
          node.closest('[data-slot="export-settings"]').getBoundingClientRect()
            .right,
      ),
    );
    assert.equal(
      await version
        .getByRole("button", { name: "v3" })
        .getAttribute("aria-pressed"),
      "true",
    );
    await demo.getByRole("tab", { name: "Compose" }).click();
    await source.locator("code").filter({ hasText: "Spacer(" }).waitFor();
    await expandCode.click();
    await demo
      .locator("pre code")
      .filter({ hasText: "GenericShape" })
      .waitFor();
    await demo.getByLabel("Sample layer").selectOption("grid");
    const swift = demo.getByRole("tab", { name: "SwiftUI" });
    await swift.click();
    await swift.press("ArrowRight");
    await demo.getByRole("tab", { name: "Compose", selected: true }).waitFor();
    await demo
      .getByRole("group", { name: "Format", exact: true })
      .getByRole("button", { name: "Composable", exact: true })
      .waitFor();
    await demo.getByLabel("Sample layer").selectOption("empty");
    await demo.getByText("Nothing selected").waitFor();
    for (const path of [
      "/privacy",
      "/compare/anima",
      "/compare/locofy",
      "/compare/builder-visual-copilot",
      "/compare/figma-code-connect",
    ]) {
      await page.goto(base + path);
      await page.locator("main h1").waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        320,
        path,
      );
      if (path.startsWith("/compare/")) {
        const table = page.getByRole("table");
        assert.ok(
          await table.evaluate(
            (node) => node.getBoundingClientRect().right <= innerWidth,
          ),
          path,
        );
      }
    }
    await page.setViewportSize({ width: 1280, height: 880 });
    await page.goto(base);
    await demo.locator("pre code").filter({ hasText: "Bloom" }).waitFor();
    const preview = await demo.locator("iframe").boundingBox();
    const code = await demo.locator("pre").boundingBox();
    assert.ok(preview.x + preview.width <= code.x);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const stage = demo.locator('[data-slot="design-stage"]');
    for (const expanded of [false, true]) {
      await demo.evaluate((node) => node.scrollIntoView());
      if (expanded)
        await demo.getByRole("button", { name: "Maximize preview" }).click();
      await stage.hover();
      const before = await page.evaluate(() => window.scrollY);
      await page.mouse.wheel(0, 140);
      await page.waitForFunction((y) => window.scrollY > y, before, {
        timeout: 3000,
      });
      assert.equal(await stage.evaluate((node) => node.scrollTop), 0);
      assert.equal(await source.evaluate((node) => node.scrollTop), 0);
    }
    assert.equal(await page.locator("#compare a").count(), 4);
    const faq = page.locator("#faq button");
    assert.equal(await faq.first().getAttribute("aria-expanded"), "true");
    await faq.nth(1).click();
    assert.equal(await faq.nth(1).getAttribute("aria-expanded"), "true");
    assert.deepEqual(errors, []);
  },
);
