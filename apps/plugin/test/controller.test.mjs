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
    finish.resolve();
    await empty.promise;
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
      assert.equal(blocks[1].title, "Tailwind Colors");
      assert.equal(blocks[2].title, "Text Styles");
    },
  );
}

for (const framework of ["HTML", "Tailwind"]) {
  test(
    `${framework} download preserves its root and referenced assets`,
    { timeout: 5000 },
    async () => {
      const converted = Promise.withResolvers();
      let archive;
      const selectedLayer = liveNode(framework === "HTML" ? rectangle : photo);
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
      };
      startPlugin(figma);
      await figma.ui.onmessage({ type: "ui-ready" });
      await converted.promise;
      // The controller clears its conversion-in-progress flag after posting the result.
      await new Promise((resolve) => setImmediate(resolve));
      await figma.ui.onmessage({ type: "download-project", format: "html" });
      assert.ok(archive);
      const files = unzipSync(new Uint8Array(archive));
      if (framework === "HTML") {
        const html = strFromU8(files["accent/index.html"]);
        assert.match(html, /width: 120px/);
        assert.match(html, /height: 40px/);
      } else {
        const html = strFromU8(files["hero-photo/index.html"]);
        assert.match(html, /bg-\[url\(images\/hero-photo-1-1\.png\)\]/);
        assert.deepEqual(
          files["hero-photo/images/hero-photo-1-1.png"],
          imageBytes,
        );
        assert.equal(selectedLayer.children[0].visible, true);
      }
    },
  );
}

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
  assert.equal(received.length, before + 1);
});
