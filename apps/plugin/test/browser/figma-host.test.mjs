import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { chromium } from "playwright-core";

test(
  "the built plugin converts, previews, and downloads across Figma's nested windows",
  { timeout: 180_000 },
  async (t) => {
    const browser = await chromium.launch({
      channel: process.env.CHROME_CHANNEL || undefined,
      timeout: 90_000,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(30_000);
    const ui = await readFile(
      new URL("../../dist/index.html", import.meta.url),
      "utf8",
    );
    const controller = await readFile(
      new URL("../../dist/code.js", import.meta.url),
      "utf8",
    );
    const events = new Map();
    const figma = {
      mode: "default",
      mixed: Symbol(),
      showUI() {},
      currentPage: { selection: [], on() {} },
      clientStorage: { getAsync: async () => ({}), setAsync: async () => {} },
      getSelectionColors: () => null,
      on: (name, cb) => events.set(name, cb),
      ui: {
        postMessage(message) {
          // Figma posts directly from the editor into the inner plugin window.
          const payload =
            message.type === "project-zip"
              ? { ...message, zip: Array.from(new Uint8Array(message.zip)) }
              : message;
          void page.evaluate((message) => {
            if (message.type === "project-zip")
              message.zip = Uint8Array.from(message.zip).buffer;
            window.frames[0].frames[0].postMessage(
              { pluginMessage: message, pluginId: "842128343887142055" },
              "*",
            );
          }, payload);
        },
      },
    };
    runInNewContext(controller, {
      figma,
      __html__: ui,
      console,
      setTimeout,
      clearTimeout,
      TextEncoder,
      TextDecoder,
    });
    await page.exposeFunction("sendToController", (message) =>
      figma.ui.onmessage(message),
    );
    await page.route("http://editor.test/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      const pages = {
        "/": '<iframe title="Sandbox" src="/sandbox" style="width:500px;height:760px"></iframe>',
        "/sandbox":
          '<script>onmessage = event => parent.sendToController(event.data.pluginMessage)</script><iframe title="Plugin" sandbox="allow-scripts allow-downloads" src="/plugin" style="width:450px;height:700px"></iframe>',
        "/plugin": ui,
      };
      return route.fulfill({
        contentType: "text/html",
        body: pages[path] || "",
      });
    });
    await page.goto("http://editor.test/");
    const plugin = page
      .frameLocator('iframe[title="Sandbox"]')
      .frameLocator('iframe[title="Plugin"]');
    await plugin.getByText("Nothing selected").waitFor();
    const rect = {
      id: "1:1",
      name: "Accent",
      type: "RECTANGLE",
      width: 32,
      height: 4,
      absoluteBoundingBox: { x: 0, y: 0, width: 32, height: 4 },
      absoluteTransform: [
        [1, 0, 0],
        [0, 1, 0],
      ],
      fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0 }, opacity: 1 }],
    };
    figma.currentPage.selection = [
      { ...rect, exportAsync: async () => ({ document: rect }) },
    ];
    events.get("selectionchange")();
    await plugin.getByText("32×4px").waitFor();
    const preview = plugin
      .frameLocator('iframe[title="Design reference rendered in HTML"]')
      .locator("body > div");
    assert.deepEqual(
      await preview.evaluate((el) => [
        el.offsetWidth,
        el.offsetHeight,
        getComputedStyle(el).backgroundColor,
      ]),
      [32, 4, "rgb(255, 0, 0)"],
    );
    await plugin.getByRole("button", { name: "Tailwind", exact: true }).click();
    await plugin.getByText("Tailwind Options", { exact: true }).waitFor();
    await plugin.getByRole("button", { name: "Download project" }).click();
    const download = page.waitForEvent("download");
    await plugin
      .locator('[data-slot="popover-content"]')
      .getByRole("button", { name: "HTML", exact: true })
      .click();
    const archive = await download;
    assert.equal(archive.suggestedFilename(), "accent-html.zip");
    const { unzipSync, strFromU8 } = await import("fflate");
    const files = unzipSync(await readFile(await archive.path()));
    assert.match(strFromU8(files["accent/index.html"]), /bg-(?:red|\[)/);
    const ellipse = {
      ...rect,
      id: "1:2",
      name: "Oval",
      type: "ELLIPSE",
      height: 12,
      absoluteBoundingBox: { ...rect.absoluteBoundingBox, height: 12 },
      strokeAlign: "INSIDE",
      strokeWeight: 2,
      strokes: rect.fills,
    };
    await plugin
      .getByRole("button", { name: "Expand Styling Options" })
      .click();
    const font = plugin.getByLabel("Base Font Family", { exact: true });
    await font.fill("Open Sans");
    let finishExport;
    const exporting = new Promise((resolve) => {
      finishExport = resolve;
    });
    figma.currentPage.selection = [
      {
        ...ellipse,
        exportAsync: async () => {
          await exporting;
          return { document: ellipse };
        },
      },
    ];
    events.get("selectionchange")();
    await plugin.getByText("Generating Tailwind code…").waitFor();
    assert.equal(await font.inputValue(), "Open Sans");
    assert.equal(
      await plugin.getByRole("button", { name: "Copy to clipboard" }).count(),
      0,
    );
    finishExport();
    await plugin.getByText("32×12px").waitFor();
    assert.equal(await font.inputValue(), "Open Sans");
    await font.press("Enter");
    await plugin.getByText("Applied", { exact: true }).waitFor();
    const oval = plugin
      .frameLocator('iframe[title="Design reference rendered in HTML"]')
      .locator('body > div[style*="border-radius"]');
    assert.deepEqual(
      await oval.evaluate((el) => [
        el.offsetWidth,
        el.offsetHeight,
        getComputedStyle(el).borderRadius,
      ]),
      [32, 12, "50%"],
    );
  },
);
