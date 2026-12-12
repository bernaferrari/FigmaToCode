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
    await demo.getByLabel("Sample layer").selectOption("icon");
    await demo
      .frameLocator('iframe[title="Design reference rendered in HTML"]')
      .locator("svg")
      .waitFor();
    await demo.getByRole("button", { name: "Expand Styling Options" }).click();
    assert.equal(
      await demo
        .getByRole("button", { name: "Embed Vectors" })
        .getAttribute("aria-pressed"),
      "false",
    );
    await demo.getByRole("tab", { name: "Compose" }).click();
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
    assert.deepEqual(errors, []);
  },
);
