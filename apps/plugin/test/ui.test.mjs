import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { runInNewContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { outputFiles } = await build({
  stdin: {
    contents: `export { PluginUI } from "plugin-ui";
      export { defaultPluginSettings } from "types/src/defaultSettings";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
  },
  bundle: true,
  external: ["react", "react/*", "react-dom", "react-dom/*"],
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  write: false,
});
const compiled = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(
  createRequire(import.meta.url),
  compiled,
  compiled.exports,
);
const { PluginUI, defaultPluginSettings } = compiled.exports;
const defaultProps = {
  code: "",
  htmlPreview: { size: { width: 0, height: 0 }, content: "" },
  warnings: [],
  colors: [],
  gradients: [],
  status: { type: "complete" },
  selectedFramework: "HTML",
  settings: defaultPluginSettings,
  setSelectedFramework() {},
  onPreferenceChanged() {},
};
const render = (props) =>
  renderToStaticMarkup(createElement(PluginUI, { ...defaultProps, ...props }));

test("the nested Figma sandbox receives editor messages and ignores preview frames", async () => {
  const { outputFiles } = await build({
    entryPoints: [
      fileURLToPath(new URL("../ui-src/messaging.ts", import.meta.url)),
    ],
    bundle: true,
    write: false,
    format: "cjs",
  });
  const parent = {};
  const window = { top: {} };
  const compiledBridge = { exports: {} };
  runInNewContext(outputFiles[0].text, {
    parent,
    window,
    module: compiledBridge,
  });
  const read = compiledBridge.exports.readHostMessage;
  const data = {
    pluginId: "842128343887142055",
    pluginMessage: { type: "code" },
  };
  assert.equal(read({ source: window.top, data }), data.pluginMessage);
  assert.equal(read({ source: parent, data }), data.pluginMessage);
  assert.equal(read({ source: {}, data }), undefined);
  assert.equal(read({ source: null, data }), undefined);
  assert.equal(read({ source: window.top, data: {} }), undefined);
});

test("an unsupported selection shows its diagnostics and keeps settings available", () => {
  const html = render({ warnings: ["STAR node is not supported"] });
  assert.match(html, /STAR node is not supported/);
  assert.match(html, /Styling Options/);
  assert.doesNotMatch(html, /Nothing selected|Copy to clipboard/);
  assert.match(render({ status: { type: "empty" } }), /Nothing selected/);
  const error = render({
    status: { type: "error", message: "Could not read layer" },
  });
  assert.match(error, /role="alert"/);
  assert.match(error, /Could not read layer/);
  assert.doesNotMatch(error, /Nothing selected|Copy to clipboard/);
});

test("palette entries paint the six-digit color provided by the host", () => {
  const html = render({
    colors: [
      {
        hex: "FF0000",
        exportValue: "#FF0000",
        colorName: "",
        contrastWhite: 3,
        contrastBlack: 7,
      },
    ],
  });
  assert.match(html, /background:#FF0000/i);
});

test("the preview replaces placeholder image sources without rewriting design text or links", () => {
  const url = "https://placehold.co/80x30";
  const html = render({
    htmlPreview: {
      size: { width: 80, height: 30 },
      content: `<div data-layer="${url}" style="background-image: url(${url})"><a href="${url}">${url}</a><img src="${url}" /></div>`,
    },
  });
  assert.equal(html.split(url).length - 1, 3);
  assert.equal(html.match(/data:image\/svg\+xml,/g)?.length, 2);
});

test("agent copy is offered alongside plain code for a completed export", () => {
  const html = render({ code: "<div />" });
  assert.match(html, /aria-label="Copy for AI"/);
  assert.match(html, /aria-label="Copy to clipboard"/);
});
