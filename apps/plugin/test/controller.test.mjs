import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { build } from "esbuild";
import { strFromU8, unzipSync } from "fflate";

const { outputFiles } = await build({
  entryPoints: [new URL("../plugin-src/code.ts", import.meta.url).pathname],
  bundle: true,
  write: false,
});

test(
  "clearing the selection supersedes an unfinished conversion",
  { timeout: 5000 },
  async () => {
    const started = Promise.withResolvers();
    const finish = Promise.withResolvers();
    const rect = {
      id: "1:1",
      name: "First",
      type: "RECTANGLE",
      width: 100,
      height: 20,
      async exportAsync() {
        started.resolve();
        await finish.promise;
        return {
          document: {
            id: this.id,
            name: this.name,
            type: this.type,
            absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 20 },
          },
        };
      },
    };
    const events = new Map();
    const messages = [];
    const empty = Promise.withResolvers();
    const figma = {
      mode: "default",
      currentPage: { selection: [rect], on() {} },
      mixed: Symbol(),
      showUI() {},
      clientStorage: { getAsync: async () => ({}) },
      on(event, callback) {
        events.set(event, callback);
      },
      ui: {
        postMessage(msg) {
          messages.push(msg.type);
          if (msg.type === "empty") empty.resolve();
        },
      },
      getSelectionColors: () => null,
    };
    runInNewContext(outputFiles[0].text, {
      figma,
      __html__: "",
      console,
      TextEncoder,
      TextDecoder,
      setTimeout,
      clearTimeout,
    });
    await figma.ui.onmessage({ type: "ui-ready" });
    await started.promise;
    figma.currentPage.selection = [];
    events.get("selectionchange")();
    assert.equal(
      messages.at(-1),
      "empty",
      "clear before the old export resolves",
    );
    finish.resolve();
    await empty.promise;
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(
      messages.filter((type) => type !== "conversionStart"),
      ["pluginSettingsChanged", "empty"],
    );
  },
);

const rectangle = {
  id: "1:2",
  name: "Accent",
  type: "RECTANGLE",
  absoluteBoundingBox: { x: 15, y: 10, width: 120, height: 40 },
  fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0 }, opacity: 1 }],
};
const photo = {
  id: "1:1",
  name: "Hero photo",
  type: "FRAME",
  absoluteBoundingBox: { x: 0, y: 0, width: 300, height: 200 },
  fills: [{ type: "IMAGE", imageRef: "photo", scaleMode: "FILL" }],
  children: [rectangle],
};
const imageBytes = Uint8Array.of(1, 2, 3);
function liveNode(document) {
  return {
    ...document,
    absoluteTransform: [
      [1, 0, document.absoluteBoundingBox.x],
      [0, 1, document.absoluteBoundingBox.y],
    ],
    visible: true,
    width: document.absoluteBoundingBox.width,
    height: document.absoluteBoundingBox.height,
    ...(document.children && { children: document.children.map(liveNode) }),
    async exportAsync({ format, colorProfile }) {
      if (format === "JSON_REST_V1")
        return { document: structuredClone(document) };
      assert.equal(format, "PNG");
      assert.equal(colorProfile, "SRGB");
      assert.ok(this.children.every((child) => !child.visible));
      return imageBytes;
    },
  };
}

function startPlugin(figma) {
  runInNewContext(outputFiles[0].text, {
    figma,
    __html__: "",
    console,
    TextEncoder,
    TextDecoder,
    setTimeout,
    clearTimeout,
  });
}

function startCodegen(settings = {}) {
  const registered = Promise.withResolvers();
  startPlugin({
    mode: "codegen",
    on() {},
    mixed: Symbol(),
    clientStorage: { getAsync: async () => settings },
    getSelectionColors: () => null,
    codegen: { on: (_, generate) => registered.resolve(generate) },
  });
  return registered.promise;
}

test(
  "keeps the generated code when the Figma palette read fails",
  { timeout: 5000 },
  async () => {
    const converted = Promise.withResolvers();
    const figma = {
      mode: "default",
      currentPage: { selection: [liveNode(rectangle)], on() {} },
      on() {},
      showUI() {},
      clientStorage: { getAsync: async () => ({ framework: "HTML" }) },
      getSelectionColors() {
        throw new Error("The live palette is temporarily unavailable");
      },
      ui: {
        postMessage(message) {
          if (message.type === "code") converted.resolve(message);
        },
      },
    };
    startPlugin(figma);
    await figma.ui.onmessage({ type: "ui-ready" });
    const result = await converted.promise;
    assert.match(result.code, /width: 120px/);
    assert.match(result.htmlPreview.content, /width: 120px/);
    assert.ok(
      result.warnings.includes(
        "Some colors could not be read from the selection.",
      ),
    );
  },
);

test("rejects obsolete and out-of-range saved preferences and invalid changes", async () => {
  const messages = [];
  const writes = [];
  const figma = {
    mode: "default",
    currentPage: { selection: [], on() {} },
    on() {},
    showUI() {},
    clientStorage: {
      getAsync: async () => ({
        framework: "Old",
        baseFontSize: -1,
        tailwindSpacing: "0rem",
        thresholdPercent: 90,
        showLayerNames: true,
      }),
      setAsync: async (_key, value) => writes.push(value),
    },
    ui: { postMessage: (message) => messages.push(message) },
  };
  startPlugin(figma);
  await figma.ui.onmessage({ type: "ui-ready" });
  const { settings } = messages.find(
    (message) => message.type === "pluginSettingsChanged",
  );
  assert.equal(settings.framework, "HTML");
  assert.equal(settings.baseFontSize, 16);
  assert.equal(settings.tailwindSpacing, "");
  assert.equal(settings.thresholdPercent, 15);
  assert.equal(settings.showLayerNames, true);
  await figma.ui.onmessage({
    type: "pluginSettingWillChange",
    key: "framework",
    value: "\n",
  });
  assert.equal(writes.length, 0);
  await figma.ui.onmessage({
    type: "pluginSettingWillChange",
    key: "framework",
    value: "Compose",
  });
  assert.equal(writes[0].framework, "Compose");
  const setSpacing = (value) =>
    figma.ui.onmessage({
      type: "pluginSettingWillChange",
      key: "tailwindSpacing",
      value,
    });
  for (const value of [0, null, "4em", "-1px", "0px", "1rem; color: red"])
    await setSpacing(value);
  assert.equal(writes.length, 1);
  await setSpacing("0.375rem");
  assert.equal(writes[1].tailwindSpacing, "0.375rem");
  await setSpacing("");
  assert.equal(writes[2].tailwindSpacing, "");
});

test("returns layer-specific Dev Mode diagnostics for unsupported selections", async () => {
  const generate = await startCodegen();
  const results = await generate({
    language: "html",
    node: liveNode({ ...rectangle, name: "Star badge", type: "STAR" }),
  });
  assert.equal(results[0].title, "Conversion warnings");
  assert.match(results[0].code, /Star badge: .*cannot export/);
  assert.ok(results.every((block) => block.code.trim()));
});

test("correlates overlapping debug requests and reads one REST snapshot per request", async () => {
  const begun = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const first = liveNode(rectangle);
  const second = liveNode({ ...rectangle, id: "1:3", name: "Second" });
  let firstReads = 0;
  first.exportAsync = async () => {
    firstReads++;
    begun.resolve();
    await finish.promise;
    return { document: rectangle };
  };
  const messages = [];
  const figma = {
    mode: "default",
    currentPage: { selection: [], on() {} },
    on() {},
    showUI() {},
    clientStorage: { getAsync: async () => ({}) },
    ui: { postMessage: (message) => messages.push(message) },
  };
  startPlugin(figma);
  await figma.ui.onmessage({ type: "ui-ready" });
  figma.currentPage.selection = [first];
  const pending = figma.ui.onmessage({
    type: "get-selection-json",
    requestId: 1,
  });
  await begun.promise;
  figma.currentPage.selection = [second];
  await figma.ui.onmessage({ type: "get-selection-json", requestId: 2 });
  finish.resolve();
  await pending;
  assert.equal(firstReads, 1);
  const replies = messages.filter(({ type }) => type === "selection-json");
  assert.deepEqual(
    replies.map(({ requestId }) => requestId),
    [2, 1],
  );
  assert.deepEqual(
    replies.map(({ data }) => data.conversion[0].name),
    ["Second", "Accent"],
  );
});

test("debug copy never returns clipboard data for empty, oversized or obsolete selections", async () => {
  const replies = [];
  const events = new Map();
  const figma = {
    mode: "default",
    currentPage: { selection: [], on() {} },
    on: (event, handler) => events.set(event, handler),
    showUI() {},
    clientStorage: { getAsync: async () => ({}) },
    ui: {
      postMessage: (message) => {
        if (message.type === "selection-json") replies.push(message);
      },
    },
  };
  startPlugin(figma);
  await figma.ui.onmessage({ type: "ui-ready" });
  const request = (requestId) =>
    figma.ui.onmessage({ type: "get-selection-json", requestId });
  await request(1);
  figma.currentPage.selection = Array(4001).fill(liveNode(rectangle));
  await request(2);
  const read = Promise.withResolvers();
  figma.currentPage.selection = [
    { ...liveNode(rectangle), exportAsync: () => read.promise },
  ];
  const pending = request(3);
  figma.currentPage.selection = [];
  events.get("selectionchange")();
  read.resolve({ document: rectangle });
  await pending;
  assert.deepEqual(
    replies.map(({ requestId, data }) => [requestId, data]),
    [
      [1, undefined],
      [2, undefined],
      [3, undefined],
    ],
  );
});

test("a reloaded UI resumes current settings and revision without rereading storage", async () => {
  const messages = [];
  let reads = 0;
  const figma = {
    mode: "default",
    currentPage: { selection: [], on() {} },
    on() {},
    showUI() {},
    clientStorage: {
      getAsync: async () => {
        reads++;
        return {};
      },
      setAsync: async () => {},
    },
    ui: { postMessage: (message) => messages.push(message) },
  };
  startPlugin(figma);
  await figma.ui.onmessage({ type: "ui-ready" });
  await figma.ui.onmessage({
    type: "pluginSettingWillChange",
    key: "framework",
    value: "Flutter",
    settingsRevision: 5,
  });
  messages.length = 0;
  await figma.ui.onmessage({ type: "ui-ready" });
  assert.equal(reads, 1);
  assert.deepEqual(
    messages.map(({ type }) => type),
    ["pluginSettingsChanged", "empty"],
  );
  assert.equal(messages[0].settings.framework, "Flutter");
  assert.equal(messages[0].settingsRevision, 5);
  assert.equal(messages[1].settingsRevision, 5);
});

test("persists preference edits in order when a storage write is slow", async () => {
  const firstWrite = Promise.withResolvers();
  const saved = [];
  const figma = {
    mode: "default",
    currentPage: { selection: [], on() {} },
    on() {},
    showUI() {},
    clientStorage: {
      getAsync: async () => ({}),
      async setAsync(_key, settings) {
        if (settings.baseFontFamily === "First") await firstWrite.promise;
        saved.push(settings.baseFontFamily);
      },
    },
    ui: { postMessage() {} },
  };
  startPlugin(figma);
  await figma.ui.onmessage({ type: "ui-ready" });
  for (const value of ["First", "Second"]) {
    await figma.ui.onmessage({
      type: "pluginSettingWillChange",
      key: "baseFontFamily",
      value,
    });
  }
  const beforeFirstWriteSettles = [...saved];
  firstWrite.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(beforeFirstWriteSettles, []);
  assert.deepEqual(saved, ["First", "Second"]);
});

test("rejects oversized Dev Mode requests before reading the Figma document", async () => {
  const generate = await startCodegen();
  let exported = false;
  const child = liveNode(rectangle);
  const layer = {
    ...liveNode(photo),
    children: Array(4000).fill(child),
    async exportAsync() {
      exported = true;
      return { document: photo };
    },
  };
  const [block] = await generate({ language: "html", node: layer });
  assert.equal(exported, false);
  assert.equal(block.title, "Conversion failed");
  assert.match(block.code, /4,000-layer limit/);
});

test("reports a Dev Mode read failure without rejecting the host callback", async () => {
  const generate = await startCodegen();
  const [block] = await generate({
    language: "html",
    node: {
      ...liveNode(rectangle),
      exportAsync: async () => {
        throw new Error("Selection is no longer available");
      },
    },
  });
  assert.equal(block.title, "Conversion failed");
  assert.match(block.code, /Selection is no longer available/);
});

test("does not download a native starter for a selection with no renderable layers", async () => {
  const messages = [];
  const vector = liveNode({ ...rectangle, type: "VECTOR" });
  const figma = {
    mode: "default",
    currentPage: { selection: [vector], on() {} },
    on() {},
    showUI() {},
    mixed: Symbol(),
    clientStorage: { getAsync: async () => ({ framework: "Compose" }) },
    getSelectionColors: () => null,
    ui: { postMessage: (message) => messages.push(message) },
  };
  startPlugin(figma);
  await figma.ui.onmessage({ type: "ui-ready" });
  await new Promise((resolve) => setImmediate(resolve));
  await figma.ui.onmessage({ type: "download-project", format: "compose" });
  assert.ok(messages.every(({ type }) => type !== "project-zip"));
  assert.match(messages.at(-1).error, /produced no code/);
});

test(
  "Dev Mode HTML keeps the selected rectangle's dimensions",
  { timeout: 5000 },
  async () => {
    const generate = await startCodegen();
    const [result] = await generate({
      language: "html",
      node: liveNode(rectangle),
    });
    assert.match(result.code, /width: 120px/);
    assert.match(result.code, /height: 40px/);
  },
);

test("Dev Mode exports mixed frames as Kotlin and includes the Dart snippet's helper", async () => {
  const generate = await startCodegen();
  const frame = liveNode({
    ...photo,
    fills: [],
    layoutMode: "HORIZONTAL",
    children: [0, 1, 2].map((n) => ({
      ...rectangle,
      id: String(n),
      layoutPositioning: n === 1 ? "ABSOLUTE" : "AUTO",
    })),
  });
  const [kotlin] = await generate({ language: "compose", node: frame });
  assert.equal(kotlin.language, "KOTLIN");
  assert.match(kotlin.code, /LayerSlot\(/);
  const [snippet, helper] = await generate({
    language: "flutter",
    node: frame,
  });
  assert.match(snippet.code, /import 'figma_layer_stack.dart'/);
  assert.equal(helper.title, "figma_layer_stack.dart");
  assert.match(helper.code, /class FigmaLayerStack extends Stack/);
});

for (const useTailwind4 of [true, false]) {
  test(
    `Dev Mode uses the configured Tailwind ${useTailwind4 ? 4 : 3} prefix`,
    { timeout: 5000 },
    async () => {
      const generate = await startCodegen({
        useTailwind4,
        tailwindSpacing: "8px",
        customTailwindPrefix: "tw-",
      });
      const blocks = await generate({
        language: "tailwind_jsx",
        node: liveNode(rectangle),
      });
      assert.match(
        blocks[0].code,
        useTailwind4 ? /className="tw:/ : /className="tw-/,
      );
      assert.match(blocks[0].code, useTailwind4 ? /tw:w-15 / : /tw-w-28 /);
      assert.equal(blocks[1].title, "Tailwind Colors");
      assert.match(blocks[1].code, /^FF0000;/);
      assert.equal(blocks[2].title, "Text Styles");
    },
  );
}

for (const framework of ["HTML", "Tailwind", "Compose"]) {
  test(
    `${framework} download preserves its root and referenced assets`,
    { timeout: 5000 },
    async () => {
      const converted = Promise.withResolvers();
      let archive;
      const selectedLayer = liveNode(framework === "HTML" ? rectangle : photo);
      let scratchRemoved = false;
      const figma = {
        mode: "default",
        currentPage: { selection: [selectedLayer], on() {} },
        clientStorage: { getAsync: async () => ({ framework }) },
        ui: {
          postMessage(message) {
            if (message.type === "code") converted.resolve();
            if (message.type === "project-zip") archive = message.zip;
          },
        },
        on() {},
        showUI() {},
        getSelectionColors: () => null,
        mixed: Symbol(),
        viewport: { bounds: { x: 0, y: 0 } },
        createRectangle: () => ({
          resizeWithoutConstraints(width, height) {
            assert.deepEqual([width, height], [300, 200]);
          },
          async setFillsAsync(fills) {
            assert.equal(fills[0].type, "IMAGE");
          },
          async exportAsync(options) {
            assert.equal(options.format, "PNG");
            assert.equal(selectedLayer.children[0].visible, true);
            return imageBytes;
          },
          remove() {
            scratchRemoved = true;
          },
        }),
      };
      startPlugin(figma);
      await figma.ui.onmessage({ type: "ui-ready" });
      await converted.promise;
      // The controller clears its conversion-in-progress flag after posting the result.
      await new Promise((resolve) => setImmediate(resolve));
      await figma.ui.onmessage({
        type: "download-project",
        format: framework === "Compose" ? "compose" : "html",
      });
      assert.ok(archive);
      assert.equal(scratchRemoved, framework !== "HTML");
      const files = unzipSync(new Uint8Array(archive));
      if (framework === "HTML") {
        const html = strFromU8(files["accent/index.html"]);
        assert.match(html, /width: 120px/);
        assert.match(html, /height: 40px/);
      } else if (framework === "Tailwind") {
        const html = strFromU8(files["hero-photo/tailwind.html"]);
        assert.match(html, /bg-\[url\(images\/hero-photo-1-1\.png\)\]/);
        const offline = strFromU8(files["hero-photo/index.html"]);
        assert.match(offline, /images\/hero-photo-1-1\.png/);
        assert.doesNotMatch(offline, /<script/);
        assert.deepEqual(
          files["hero-photo/images/hero-photo-1-1.png"],
          imageBytes,
        );
        assert.equal(selectedLayer.children[0].visible, true);
      } else {
        const kotlin = strFromU8(files["src/main/kotlin/GeneratedScreen.kt"]);
        assert.match(
          kotlin,
          /painterResource\(R\.drawable\.figma_hero_photo_1_1\)/,
        );
        assert.deepEqual(
          files["src/main/res/drawable-nodpi/figma_hero_photo_1_1.png"],
          imageBytes,
        );
        assert.equal(selectedLayer.children[0].visible, true);
      }
    },
  );
}

test("a pending ZIP disables stale output and clears a deselected preview immediately", async () => {
  const events = new Map();
  const converted = Promise.withResolvers();
  const started = Promise.withResolvers();
  const exportResult = Promise.withResolvers();
  const messages = [];
  const selected = liveNode(rectangle);
  const figma = {
    mode: "default",
    currentPage: { selection: [selected], on() {} },
    on: (event, callback) => events.set(event, callback),
    showUI() {},
    mixed: Symbol(),
    clientStorage: { getAsync: async () => ({}) },
    getSelectionColors: () => null,
    ui: {
      postMessage(message) {
        messages.push(message);
        if (message.type === "code") converted.resolve();
      },
    },
  };
  startPlugin(figma);
  await figma.ui.onmessage({ type: "ui-ready" });
  await converted.promise;
  await new Promise((resolve) => setImmediate(resolve));

  selected.exportAsync = () => {
    started.resolve();
    return exportResult.promise;
  };
  const downloading = figma.ui.onmessage({
    type: "download-project",
    format: "html",
  });
  await started.promise;
  figma.currentPage.selection = [liveNode({ ...rectangle, id: "2:3" })];
  events.get("selectionchange")();
  assert.equal(messages.at(-1).type, "conversionStart");
  figma.currentPage.selection = [];
  events.get("selectionchange")();
  assert.equal(messages.at(-1).type, "empty");

  exportResult.resolve({ document: rectangle });
  await downloading;
  assert.equal(messages.at(-1).type, "project-zip");
  assert.equal(messages.at(-1).fileName, "accent-html.zip");
  assert.equal(messages.filter(({ type }) => type === "code").length, 1);
});

test("storage failure falls back to defaults and page switches move the live subscription", async () => {
  const events = new Map();
  const received = [];
  function page() {
    const listeners = new Map();
    return {
      selection: [],
      listeners,
      on: (name, cb) => listeners.set(name, cb),
      off(name, cb) {
        assert.equal(listeners.get(name), cb);
        listeners.delete(name);
      },
    };
  }
  const first = page();
  const figma = {
    mode: "default",
    currentPage: first,
    showUI() {},
    on: (name, cb) => events.set(name, cb),
    clientStorage: {
      getAsync: async () => {
        throw new Error("Storage unavailable");
      },
    },
    ui: { postMessage: (msg) => received.push(msg) },
  };
  startPlugin(figma);
  await figma.ui.onmessage({ type: "ui-ready" });
  assert.equal(received[0].settings.framework, "HTML");
  assert.equal(received.at(-1).type, "empty");
  const next = page();
  figma.currentPage = next;
  events.get("currentpagechange")();
  assert.equal(first.listeners.size, 0);
  assert.equal(next.listeners.size, 1);
  const before = received.length;
  next.listeners.get("nodechange")({ nodeChanges: [{ type: "CREATE" }] });
  assert.equal(received.length, before);
});

test("ignores unrelated edits and updates when a selected frame loses a child", async () => {
  const messages = [];
  const selection = liveNode({ ...photo, fills: [] });
  let onNodeChange;
  const figma = {
    mode: "default",
    mixed: Symbol(),
    showUI() {},
    on() {},
    currentPage: {
      selection: [selection],
      on: (_, callback) => {
        onNodeChange = callback;
      },
    },
    clientStorage: { getAsync: async () => ({}) },
    getSelectionColors: () => null,
    ui: { postMessage: (message) => messages.push(message) },
  };
  startPlugin(figma);
  await figma.ui.onmessage({ type: "ui-ready" });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const conversions = () =>
    messages.filter(({ type }) => type === "code").length;
  await settle();
  assert.equal(conversions(), 1);
  const unrelated = liveNode({ ...rectangle, id: "20:20" });
  onNodeChange({
    nodeChanges: [{ type: "CREATE", id: unrelated.id, node: unrelated }],
  });
  await settle();
  assert.equal(conversions(), 1);

  const oldChild = selection.children.pop();
  const removed = { id: oldChild.id, removed: true, type: oldChild.type };
  onNodeChange({
    nodeChanges: [{ type: "DELETE", id: removed.id, node: removed }],
  });
  await settle();
  assert.equal(conversions(), 2);
});

test("Dev Mode omits an empty Tailwind color palette", async () => {
  const generate = await startCodegen();
  const blocks = await generate({
    language: "tailwind",
    node: liveNode({ ...rectangle, fills: [] }),
  });
  assert.ok(blocks.some(({ title }) => title === "Code"));
  assert.ok(blocks.every(({ code }) => code.trim()));
});

for (const settings of [
  { framework: "HTML", htmlGenerationMode: "styled-components" },
  { framework: "Tailwind", tailwindGenerationMode: "jsx" },
  { framework: "Compose", composeGenerationMode: "screen" },
  { framework: "Flutter", flutterGenerationMode: "fullApp" },
  { framework: "SwiftUI", swiftUIGenerationMode: "preview" },
]) {
  test(
    `${settings.framework} does not expose boilerplate for an unsupported selection`,
    { timeout: 5000 },
    async () => {
      const converted = Promise.withResolvers();
      const figma = {
        mode: "default",
        currentPage: {
          selection: [
            liveNode({ ...rectangle, name: "Board", type: "WIDGET" }),
          ],
          on() {},
        },
        on() {},
        showUI() {},
        mixed: Symbol(),
        getSelectionColors: () => null,
        clientStorage: { getAsync: async () => settings },
        ui: {
          postMessage(message) {
            if (message.type === "code" || message.type === "error")
              converted.resolve(message);
          },
        },
      };
      startPlugin(figma);
      await figma.ui.onmessage({ type: "ui-ready" });
      const result = await converted.promise;
      assert.equal(result.type, "code");
      assert.ok(
        result.warnings.includes(
          `Board: ${settings.framework} cannot export this widget layer.`,
        ),
      );
      assert.equal(result.code.trim(), "");
      assert.equal(result.files.length, 0);
    },
  );
}
