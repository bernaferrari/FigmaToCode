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
    let holdCodeReply;
    const deliverHostMessage = (message) => {
      const payload =
        message.type === "project-zip"
          ? { ...message, zip: Array.from(new Uint8Array(message.zip)) }
          : message;
      return page.evaluate((message) => {
        if (message.type === "project-zip")
          message.zip = Uint8Array.from(message.zip).buffer;
        window.frames[0].frames[0].postMessage(
          { pluginMessage: message, pluginId: "842128343887142055" },
          "*",
        );
      }, payload);
    };
    const holdNextCodeReply = () =>
      new Promise((resolve) => {
        holdCodeReply = resolve;
      });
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
          if (message.type === "code" && holdCodeReply) {
            const reply = holdCodeReply;
            holdCodeReply = undefined;
            reply(message);
          } else {
            void deliverHostMessage(message);
          }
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
    figma.getSelectionColors = () => ({
      paints: [rect.fills[0], { ...rect.fills[0], opacity: 0.25 }],
    });
    figma.currentPage.selection = [
      { ...rect, exportAsync: async () => ({ document: rect }) },
    ];
    events.get("selectionchange")();
    await plugin.getByText("32×4px").waitFor();
    const outputTabs = plugin.getByRole("tablist", { name: "Export outputs" });
    const mode = plugin.getByRole("group", { name: "Format", exact: true });
    const tabHighlight = outputTabs.locator(
      '[data-slot="output-tab-highlight"]',
    );
    await mode.getByText("Format", { exact: true }).waitFor();
    await plugin.getByRole("heading", { name: "Code", exact: true }).waitFor();
    const codeCopy = plugin.getByRole("button", {
      name: "Copy to clipboard",
      exact: true,
    });
    const downloadButton = plugin.getByRole("button", {
      name: "Download project",
      exact: true,
    });
    assert.equal(await codeCopy.count(), 1);
    const colorChip = plugin.locator("pre code .color-chip").first();
    assert.equal(
      await colorChip.evaluate((node) => node.style.backgroundColor),
      "rgb(255, 0, 0)",
    );
    const agentCopy = plugin.getByRole("button", {
      name: "Copy for AI",
      exact: true,
    });
    await agentCopy.evaluate(() => {
      document.execCommand = () => {
        document.body.dataset.agentExport = document.getSelection().toString();
        return true;
      };
    });
    await agentCopy.click();
    const payload = JSON.parse(
      await plugin.locator("body").getAttribute("data-agent-export"),
    );
    assert.ok(payload.code.length > 0);
    assert.ok(Array.isArray(payload.diagnostics));
    assert.ok(payload.settings.framework);
    await agentCopy.waitFor();
    const originalX = (await downloadButton.boundingBox()).x;
    await codeCopy.evaluate(() => {
      document.execCommand = () => true;
    });
    await codeCopy.click();
    await plugin
      .getByRole("button", { name: "Copied!", exact: true })
      .waitFor();
    const copiedButton = plugin.getByRole("button", {
      name: "Copied!",
      exact: true,
    });
    const label = await copiedButton
      .getByText("Copied", { exact: true })
      .boundingBox();
    const bounds = await copiedButton.boundingBox();
    assert.ok(
      label.y >= bounds.y && label.y + label.height <= bounds.y + bounds.height,
    );
    assert.ok(
      label.x >= bounds.x && label.x + label.width <= bounds.x + bounds.width,
    );
    assert.equal((await downloadButton.boundingBox()).x, originalX);

    const opacitySwatch = plugin
      .getByRole("button", { name: "Copy color", exact: false })
      .filter({ hasText: "25%" });
    assert.equal(
      await opacitySwatch
        .locator("span[style]")
        .evaluate((el) => getComputedStyle(el).opacity),
      "0.25",
    );
    await opacitySwatch.evaluate(() => {
      document.execCommand = () => false;
    });
    await opacitySwatch.click();
    await opacitySwatch.getByText("Copy failed", { exact: true }).waitFor();
    await opacitySwatch.evaluate(() => {
      document.execCommand = () => true;
    });
    await opacitySwatch.click();
    await opacitySwatch.getByText("Copied", { exact: true }).waitFor();
    await opacitySwatch.evaluate(() => {
      delete document.execCommand;
    });
    figma.getSelectionColors = () => null;

    const formatContrast = await mode
      .getByRole("button", { pressed: true })
      .evaluate((el) => {
        const { color, backgroundColor } = getComputedStyle(el);
        const canvas = document.createElement("canvas").getContext("2d");
        const luminance = (cssColor) => {
          canvas.fillStyle = cssColor;
          canvas.fillRect(0, 0, 1, 1);
          const pixel = canvas.getImageData(0, 0, 1, 1).data;
          return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
            const channel = pixel[index] / 255;
            const linear =
              channel <= 0.04045
                ? channel / 12.92
                : ((channel + 0.055) / 1.055) ** 2.4;
            return sum + weight * linear;
          }, 0);
        };
        const foreground = luminance(color),
          background = luminance(backgroundColor);
        return (
          (Math.max(foreground, background) + 0.05) /
          (Math.min(foreground, background) + 0.05)
        );
      });
    assert.ok(formatContrast >= 4.5, `Format contrast was ${formatContrast}`);
    await plugin
      .locator("pre code span.token")
      .getByText(/^background(?:-color)?$/)
      .first()
      .waitFor();
    const [htmlTab, tailwindTab, flutterTab, swiftTab, composeTab, aboutTab] =
      await outputTabs.getByRole("tab").evaluateAll((tabs) =>
        tabs.map((tab) => {
          const { x, y, width } = tab.getBoundingClientRect();
          return { x, y, width };
        }),
      );
    for (const tab of [tailwindTab, flutterTab, swiftTab]) {
      assert.ok(Math.abs(tab.width - htmlTab.width) < 1);
    }
    assert.equal(composeTab.width, aboutTab.width);
    assert.ok(composeTab.width < swiftTab.width);
    assert.equal(composeTab.y, aboutTab.y);
    assert.ok(swiftTab.x < composeTab.x && composeTab.x < aboutTab.x);
    const compose = outputTabs.getByRole("tab", {
      name: "Compose",
      exact: true,
    });
    for (const dark of [false, true]) {
      await plugin.locator("html").evaluate((el, dark) => {
        el.classList.toggle("figma-dark", dark);
      }, dark);
      for (const tab of [
        outputTabs.getByRole("tab", { name: "Tailwind" }),
        compose,
      ]) {
        await page.mouse.move(1, 1);
        const readColors = (el) => {
          const { backgroundColor, color } = getComputedStyle(el);
          return { backgroundColor, color };
        };
        const resting = await tab.evaluate(readColors);
        await tab.hover();
        const hovered = await tab.evaluate(readColors);
        assert.equal(hovered.backgroundColor, resting.backgroundColor);
        assert.notEqual(hovered.color, resting.color);
        assert.equal(await tab.getAttribute("aria-selected"), "false");
      }
      assert.notEqual(
        await compose
          .locator("svg")
          .evaluate((el) => getComputedStyle(el).filter),
        "none",
      );
    }
    await plugin
      .locator("html")
      .evaluate((el) => el.classList.remove("figma-dark"));
    await compose.locator('svg[aria-hidden="true"]').waitFor();
    await compose.click();
    await mode
      .getByRole("button", { name: "Composable", exact: true })
      .waitFor();
    assert.equal(
      await plugin
        .getByRole("button", { name: "Download project" })
        .isEnabled(),
      true,
    );
    const kotlin = plugin.locator("pre code");
    assert.match(
      await kotlin.textContent(),
      /Modifier\n +\.width\(32\.dp\)\n +\.height\(4\.dp\)/,
    );
    assert.equal(
      await kotlin.evaluate((el) => getComputedStyle(el).whiteSpace),
      "pre-wrap",
    );
    assert.equal(
      await colorChip.evaluate((node) => node.style.backgroundColor),
      "rgb(255, 0, 0)",
    );
    const viewport = plugin.locator('[data-slot="scroll-area-viewport"]');
    await viewport.evaluate((node) => (node.scrollTop = node.scrollHeight));
    await compose.press("ArrowRight");
    await plugin.getByRole("heading", { name: "Figma to Code" }).waitFor();
    assert.equal(await viewport.evaluate((node) => node.scrollTop), 0);
    assert.equal(
      await outputTabs
        .getByRole("tab", { name: "About", exact: true })
        .getAttribute("aria-selected"),
      "true",
    );
    assert.equal(
      await tabHighlight.evaluate((el) => el.getAnimations().length),
      0,
    );
    // A delayed debug export must not overwrite a later copy after leaving About.
    const debugCopy = plugin.getByRole("button", {
      name: "Copy Selection JSON",
    });
    const json = Promise.withResolvers();
    const postMessage = figma.ui.postMessage;
    figma.ui.postMessage = (message) => {
      if (message.type === "selection-json") json.resolve(message);
      else postMessage(message);
    };
    await debugCopy.click();
    const reply = await json.promise;
    figma.ui.postMessage = postMessage;
    await compose.click();
    await codeCopy.evaluate(() => {
      document.execCommand = () => {
        document.body.dataset.copied = document.getSelection().toString();
        return true;
      };
      window.addEventListener("message", ({ data }) => {
        if (data.pluginMessage?.type === "selection-json")
          requestAnimationFrame(() => (document.body.dataset.gotJson = "true"));
      });
    });
    await codeCopy.click();
    await plugin
      .getByRole("button", { name: "Copied!", exact: true })
      .waitFor();
    await deliverHostMessage(reply);
    const received = plugin.locator('body[data-got-json="true"]');
    assert.match(await received.getAttribute("data-copied"), /Modifier/);
    await received.evaluate(() => {
      delete document.execCommand;
    });

    // A failed browser handoff should release the download button and report
    // the error only on the output for which it occurred.
    await downloadButton.evaluate(() => {
      const create = URL.createObjectURL;
      URL.createObjectURL = () => {
        URL.createObjectURL = create;
        throw new Error("Download unavailable");
      };
    });
    await downloadButton.click();
    const downloadError = plugin
      .getByRole("alert")
      .filter({ hasText: "Could not start the download" });
    await downloadError.waitFor({ timeout: 5000 });
    assert.equal(await downloadButton.isEnabled(), true);
    await outputTabs.getByRole("tab", { name: "HTML", exact: true }).click();
    await downloadError.waitFor({ state: "detached", timeout: 5000 });
    const preview = plugin
      .frameLocator('iframe[title="Design reference rendered in HTML"]')
      .locator('div[style*="background"]');
    assert.deepEqual(
      await preview.evaluate((el) => [
        el.offsetWidth,
        el.offsetHeight,
        getComputedStyle(el).backgroundColor,
      ]),
      [32, 4, "rgb(255, 0, 0)"],
    );
    await plugin.getByRole("tab", { name: "Tailwind", exact: true }).click();
    const tailwindMode = mode.getByRole("button", {
      name: "Twig",
      exact: true,
    });
    const flutterMode = mode.getByRole("button", {
      name: "Widget",
      exact: true,
    });
    await tailwindMode.waitFor();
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
    assert.match(strFromU8(files["accent/index.html"]), /background/);
    assert.doesNotMatch(strFromU8(files["accent/index.html"]), /<script/);
    assert.match(strFromU8(files["accent/tailwind.html"]), /bg-(?:red|\[)/);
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
    const prefix = plugin.getByLabel("Custom Class Prefix", { exact: true });
    const version = plugin.getByRole("group", { name: "Version", exact: true });
    const v3 = version.getByRole("button", { name: "v3" });
    const v4 = version.getByRole("button", { name: "v4" });
    assert.equal(await version.isVisible(), false);
    assert.equal(await prefix.isVisible(), false);
    await plugin
      .getByText("Advanced Tailwind settings", { exact: true })
      .click();
    assert.equal(await v4.getAttribute("aria-pressed"), "true");
    const spacing = plugin.getByLabel("Spacing Unit (--spacing)", {
      exact: true,
    });
    assert.equal(await spacing.getAttribute("placeholder"), "0.25rem");
    await spacing.fill("0rem");
    assert.equal(await spacing.getAttribute("aria-invalid"), "true");
    await spacing.fill("0.5rem");
    await plugin.getByText(/gives 32px of padding/).waitFor();
    await spacing.press("Enter");
    const renderedCode = plugin.locator("pre code").first();
    await renderedCode.filter({ hasText: "w-4 h-0.5" }).waitFor();
    await downloadButton.click();
    const customDownload = page.waitForEvent("download");
    await plugin
      .locator('[data-slot="popover-content"]')
      .getByRole("button", { name: "HTML", exact: true })
      .click();
    const customFiles = unzipSync(
      await readFile(await (await customDownload).path()),
    );
    const customPage = strFromU8(customFiles["accent/tailwind.html"]);
    assert.match(customPage, /@theme \{ --spacing: 0\.5rem; \}/);
    assert.match(customPage, /w-4 h-0\.5/);
    await v3.click();
    await spacing.waitFor({ state: "detached" });
    await renderedCode.filter({ hasText: "w-8 h-1" }).waitFor();
    await v4.click();
    assert.equal(await spacing.inputValue(), "0.5rem");
    await spacing.fill("");
    await spacing.press("Enter");
    await renderedCode.filter({ hasText: "w-8 h-1" }).waitFor();
    await prefix.fill("tw3-");
    assert.equal(await prefix.getAttribute("aria-invalid"), "true");
    await v3.click();
    assert.equal(await prefix.inputValue(), "tw3-");
    assert.equal(await prefix.getAttribute("aria-invalid"), "false");
    await v4.click();
    assert.equal(await prefix.getAttribute("aria-invalid"), "true");
    assert.equal(
      await plugin
        .getByRole("button", { name: "Done", exact: true })
        .isDisabled(),
      true,
    );
    await prefix.fill("");
    const font = plugin.getByLabel("Base Font Family", { exact: true });
    await font.fill("Open Sans");
    const pendingPanel = plugin.locator('[role="tabpanel"][aria-busy="true"]');
    const codePreview = plugin.locator("pre").first();
    const outputBounds = await codePreview.boundingBox();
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
    await pendingPanel.waitFor();
    await plugin.getByText("32×4px").waitFor();
    assert.deepEqual(await codePreview.boundingBox(), outputBounds);
    assert.equal(await font.inputValue(), "Open Sans");
    assert.equal(
      await plugin
        .getByRole("button", { name: "Copy to clipboard" })
        .first()
        .isDisabled(),
      true,
    );
    finishExport();
    await plugin.getByText("32×12px").waitFor();
    assert.equal(await font.inputValue(), "Open Sans");
    await font.press("Enter");
    await plugin.getByText("Applied", { exact: true }).waitFor();
    await font.fill("Another draft");
    assert.equal(await plugin.getByText("Applied", { exact: true }).count(), 0);
    await font.fill("Open Sans");
    const oval = plugin
      .frameLocator('iframe[title="Design reference rendered in HTML"]')
      .locator('div[style*="border-radius"]');
    assert.deepEqual(
      await oval.evaluate((el) => [
        el.offsetWidth,
        el.offsetHeight,
        getComputedStyle(el).borderRadius,
      ]),
      [32, 12, "50%"],
    );

    await pendingPanel.waitFor({ state: "hidden" });
    const previousCode = await codePreview.textContent();
    const codePosition = (el) => {
      const viewport = el.closest('[data-slot="scroll-area-viewport"]');
      return el.getBoundingClientRect().top + viewport.scrollTop;
    };
    const previousCodeTop = await codePreview.evaluate(codePosition);
    let finishFlutterExport;
    const exportingFlutter = new Promise((resolve) => {
      finishFlutterExport = resolve;
    });
    figma.currentPage.selection = [
      {
        ...ellipse,
        exportAsync: async () => {
          await exportingFlutter;
          return { document: ellipse };
        },
      },
    ];
    await tabHighlight.evaluate((el) => {
      el.parentElement.addEventListener(
        "click",
        () => {
          requestAnimationFrame(() => {
            const [animation] = el.getAnimations();
            el.dataset.slideDuration = String(
              animation?.effect.getTiming().duration,
            );
          });
        },
        { once: true },
      );
    });
    await outputTabs.getByRole("tab", { name: "Flutter", exact: true }).click();
    await pendingPanel.waitFor();
    await outputTabs.locator('[data-slide-duration="150"]').waitFor();
    assert.equal(
      await outputTabs.getByRole("tab", { selected: true }).textContent(),
      "Flutter",
    );
    await tabHighlight.evaluate((el) =>
      Promise.all(el.getAnimations().map((animation) => animation.finished)),
    );
    const highlight = await tabHighlight.boundingBox();
    const flutterBounds = await outputTabs
      .getByRole("tab", { name: "Flutter" })
      .boundingBox();
    assert.ok(Math.abs(highlight.x - flutterBounds.x) < 1);
    assert.ok(Math.abs(highlight.width - flutterBounds.width) < 1);
    assert.equal(await codePreview.textContent(), previousCode);
    assert.equal(await codePreview.evaluate(codePosition), previousCodeTop);
    assert.equal(await plugin.getByText("32×12px").isVisible(), true);
    assert.equal(await flutterMode.count(), 0);
    assert.equal(await plugin.getByText("Generating Flutter code…").count(), 0);
    assert.equal(
      await plugin
        .getByRole("button", { name: "Download project" })
        .isDisabled(),
      true,
    );
    finishFlutterExport();
    await flutterMode.waitFor();
    assert.match(
      await plugin.locator("pre").first().textContent(),
      /OvalBorder/,
    );
    assert.equal(
      await plugin.getByRole("button", { name: "Download source" }).isEnabled(),
      true,
    );
    await outputTabs
      .getByRole("tab", { name: "Tailwind", exact: true })
      .click();
    await tailwindMode.waitFor();

    await plugin.locator("body").evaluate((body) => {
      let replies = 0;
      window.addEventListener("message", ({ data }) => {
        if (data.pluginMessage?.type === "code") {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              body.dataset.receivedCodeReplies = String(++replies);
            });
          });
        }
      });
    });
    const clickTab = async (name) => {
      const reply = holdNextCodeReply();
      await outputTabs.getByRole("tab", { name, exact: true }).click();
      return reply;
    };
    const firstFlutterReply = await clickTab("Flutter");
    const htmlReply = await clickTab("HTML");
    const latestFlutterReply = await clickTab("Flutter");
    const flutterTabButton = outputTabs.getByRole("tab", {
      name: "Flutter",
      exact: true,
    });
    for (const [index, staleReply] of [
      htmlReply,
      firstFlutterReply,
    ].entries()) {
      await deliverHostMessage(staleReply);
      await plugin
        .locator(`body[data-received-code-replies="${index + 1}"]`)
        .waitFor();
      assert.equal(
        await flutterTabButton.getAttribute("aria-selected"),
        "true",
      );
      assert.equal(await pendingPanel.isVisible(), true);
      assert.equal(await codePreview.textContent(), previousCode);
    }
    await deliverHostMessage(latestFlutterReply);
    await flutterMode.waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await outputTabs
      .getByRole("tab", { name: "Tailwind", exact: true })
      .click();
    assert.equal(
      await tabHighlight.evaluate((el) => el.getAnimations().length),
      0,
    );
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await tailwindMode.waitFor();

    const designGrid = (width, columns) => {
      const tiles = Array.from({ length: 3 }, (_, index) => ({
        ...rect,
        id: `${width}:${index + 1}`,
        height: 20,
        layoutSizingHorizontal: "FILL",
        ...(columns === 3 &&
          index === 0 && {
            type: "TEXT",
            characters: "Notes\nDetails",
            style: {
              textAlignHorizontal: "LEFT",
              textAlignVertical: "TOP",
              textAutoResize: "HEIGHT",
            },
          }),
      }));
      const doc = {
        ...rect,
        id: `${width}:0`,
        name: `Catalog @ ${width}`,
        type: "FRAME",
        width,
        height: 120,
        absoluteBoundingBox: {
          ...rect.absoluteBoundingBox,
          width,
          height: 120,
        },
        layoutMode: "GRID",
        children: tiles,
      };
      return {
        ...doc,
        gridAutoTracks: "ROWS",
        gridItemsPositioning: "ROW_AUTO_FLOW",
        gridColumnSizes: Array.from({ length: columns }, () => ({
          type: "FLEX",
          value: 1,
        })),
        gridRowSizes: Array.from(
          { length: Math.ceil(tiles.length / columns) },
          () => ({ type: "HUG" }),
        ),
        gridRowGap: 5,
        gridColumnGap: 5,
        children: tiles.map((tile, index) => ({
          ...tile,
          getStyledTextSegments: () =>
            [
              {
                characters: "Notes\n",
                paragraphIndent: 12,
                paragraphSpacing: 6,
                textWrapStyle: "BALANCE",
              },
              { characters: "Details", listOptions: { type: "UNORDERED" } },
            ].map((format, index) => ({
              start: index * 6,
              end: index === 0 ? 6 : 13,
              fills: [],
              fontName: {
                family: "Inter",
                style: "Regular",
                variationSettings: { wght: 550 },
              },
              fontSize: 14,
              fontWeight: 550,
              lineHeight: { unit: "PIXELS", value: 18 },
              letterSpacing: { unit: "PIXELS", value: 0 },
              listOptions: { type: "NONE" },
              indentation: 0,
              openTypeFeatures: {},
              textDecoration: "NONE",
              textCase: "ORIGINAL",
              ...format,
            })),
          gridRowAnchorIndex: Math.floor(index / columns),
          gridColumnAnchorIndex: index % columns,
          gridRowSpan: 1,
          gridColumnSpan: 1,
          gridChildHorizontalAlign: "MIN",
          gridChildVerticalAlign: "MIN",
        })),
        exportAsync: async () => ({ document: doc }),
      };
    };
    figma.currentPage.selection = [designGrid(640, 3), designGrid(300, 2)];
    events.get("selectionchange")();
    await plugin.getByText("640×240px").waitFor();
    const responsivePreview = plugin.frameLocator(
      'iframe[title="Design reference rendered in HTML"]',
    );
    assert.equal(
      await responsivePreview
        .locator("body")
        .evaluate((body) => body.offsetWidth),
      640,
    );
    await plugin.getByRole("button", { name: "Download project" }).click();
    const responsiveDownload = page.waitForEvent("download");
    await plugin
      .locator('[data-slot="popover-content"]')
      .getByRole("button", { name: "HTML", exact: true })
      .click();
    const responsiveArchive = await responsiveDownload;
    assert.equal(responsiveArchive.suggestedFilename(), "catalog-html.zip");
    const web = await browser.newPage({
      viewport: { width: 1200, height: 800 },
    });
    const downloaded = unzipSync(
      await readFile(await responsiveArchive.path()),
    );
    await web.setContent(strFromU8(downloaded["catalog/index.html"]));
    const measure = (width) =>
      web.evaluate((width) => {
        document.body.style.width = width + "px";
        const visible = [
          ...document.querySelectorAll("[data-figma-breakpoint]"),
        ].filter((variant) => getComputedStyle(variant).display !== "none");
        const [variant] = visible;
        const grid = variant.firstElementChild;
        return [
          visible.length,
          Number(variant.dataset.figmaBreakpoint),
          grid.clientWidth,
          getComputedStyle(grid).gridTemplateColumns.split(" ").length,
        ];
      }, width);
    assert.deepEqual(await measure(639), [1, 300, 639, 2]);
    assert.deepEqual(await measure(640), [1, 640, 640, 3]);
    const typography = await web
      .locator('[data-figma-breakpoint="640"] p')
      .evaluate((paragraph) => [
        getComputedStyle(paragraph).textIndent,
        getComputedStyle(paragraph).marginBlockEnd,
        getComputedStyle(paragraph).textWrapStyle,
        getComputedStyle(paragraph.firstElementChild).fontVariationSettings,
        paragraph.parentElement.querySelector("li")?.textContent,
      ]);
    assert.deepEqual(typography, [
      "12px",
      "6px",
      "balance",
      '"wght" 550',
      "Details",
    ]);
    assert.deepEqual(await measure(320), [1, 300, 320, 2]);
    const rows = await web
      .locator('[data-figma-breakpoint="300"]')
      .evaluate((variant) => {
        const grid = variant.firstElementChild;
        const item = grid.lastElementChild;
        const before = item.getBoundingClientRect().top;
        grid.firstElementChild.remove();
        return [before, item.getBoundingClientRect().top];
      });
    assert.deepEqual(rows, [25, 0]);

    figma.currentPage.selection = Array.from({ length: 40 }, (_, index) => {
      const doc = { ...rect, id: `long:${index}`, name: `Layer ${index}` };
      return { ...doc, exportAsync: async () => ({ document: doc }) };
    });
    events.get("selectionchange")();
    await plugin.getByText("32×160px", { exact: true }).waitFor();
    const showMore = plugin.getByRole("button", {
      name: "Show more code",
      exact: true,
    });
    await showMore.click();
    const showLess = plugin.getByRole("button", {
      name: "Show less code",
      exact: true,
    });
    assert.equal(await showLess.getAttribute("aria-expanded"), "true");
    const codeToolbar = plugin.getByRole("heading", {
      name: "Code",
      exact: true,
    });
    await codeToolbar.evaluate((heading) => {
      const viewport = heading.closest('[data-slot="scroll-area-viewport"]');
      viewport.scrollTop = heading.parentElement.offsetTop + 150;
    });
    assert.ok(
      await codeToolbar.evaluate((heading) => {
        const viewport = heading.closest('[data-slot="scroll-area-viewport"]');
        const top =
          heading.getBoundingClientRect().top -
          viewport.getBoundingClientRect().top;
        return top >= 0 && top < 40 && viewport.scrollTop > 0;
      }),
    );
    await outputTabs.getByRole("tab", { name: "HTML", exact: true }).click();
    await mode.getByRole("button", { name: "Svelte", exact: true }).waitFor();
    assert.equal(await showMore.getAttribute("aria-expanded"), "false");
    assert.equal(
      await plugin
        .getByText(
          /^(HTML|Tailwind|Flutter|SwiftUI|Compose) (output|options)$/i,
        )
        .count(),
      0,
    );
    figma.currentPage.selection = Array.from({ length: 20 }, (_, index) => {
      const doc = {
        ...rect,
        id: `warnings:${index}`,
        name: `Unsupported layer ${index}`,
        type: "CODE_BLOCK",
      };
      return { ...doc, exportAsync: async () => ({ document: doc }) };
    });
    events.get("selectionchange")();
    const warningsToggle = plugin.getByRole("button", {
      name: "20 conversion warnings",
    });
    await warningsToggle.waitFor();
    const warnings = warningsToggle.locator("..");
    const warningViewport = warnings.locator(
      '[data-slot="scroll-area-viewport"]',
    );
    const [visibleHeight, fullHeight] = await warningViewport.evaluate(
      (element) => [element.clientHeight, element.scrollHeight],
    );
    assert.equal(visibleHeight, 192);
    assert.ok(fullHeight > visibleHeight);
    await warningViewport.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    assert.ok(
      await warningViewport.evaluate((element) => element.scrollTop > 0),
    );
    await warnings
      .locator('[data-slot="scroll-area-thumb"]')
      .waitFor({ state: "attached" });
    await warningsToggle.click();
    await warningViewport.waitFor({ state: "detached" });

    // The controller survives an iframe reload. The fresh iframe must resume
    // its current revision, receive the selection and accept the next edit.
    figma.currentPage.selection = [
      { ...rect, exportAsync: async () => ({ document: rect }) },
    ];
    events.get("selectionchange")();
    await plugin.getByText("32×4px").waitFor();
    await outputTabs.getByRole("tab", { name: "Tailwind" }).click();
    await tailwindMode.waitFor();
    const pluginFrame = page
      .frames()
      .find((frame) => frame.url().endsWith("/plugin"));
    await pluginFrame.goto(pluginFrame.url());
    await tailwindMode.waitFor();
    await plugin.getByText("32×4px").waitFor();
    await compose.click();
    await mode
      .getByRole("button", { name: "Composable", exact: true })
      .waitFor();
  },
);
