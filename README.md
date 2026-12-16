[![Figma to Code](assets/readme-header.png)](https://figma-to-code-plugin.vercel.app/)

<h1 align="center">Figma to Code</h1>

<p align="center">
  Turn Figma layers into editable HTML, React, Svelte, Tailwind CSS, Flutter, SwiftUI, or Jetpack Compose code.<br>
  Free and open source. Conversion runs inside Figma without uploading your design to another service.
</p>

<p align="center">
  <a href="https://www.figma.com/community/plugin/842128343887142055"><strong>Install the plugin</strong></a>
  ·
  <a href="https://figma-to-code-plugin.vercel.app/#preview"><strong>Try it with sample layers</strong></a>
  ·
  <a href="#how-conversion-works">Explore the source</a>
</p>

## For AI agents and developers

Choose **Copy for AI** to copy the current code, companion files, settings, palette and warnings. For offline conversion outside Figma, use **About → Copy Selection JSON** and save the result as a JSON file. Try the included sample from a checkout with Node 24 and pnpm 11.

```sh
pnpm install
pnpm --filter @figma-to-code/core build
node packages/cli/src/cli.js convert apps/web/public/agents/sample.json --target react-tailwind --json
```

The [agent guide](apps/web/public/agents/guide.md) covers the SDK, CLI, MCP tools, self-hosted HTTP API and Figma links. See the [skill](apps/web/public/agents/figma-to-code/SKILL.md) and [JSON schemas](apps/web/public/agents/schema.json). Local JSON conversion works offline. Links require Figma access. HTTP sends your selection to the chosen server. REST exports use image placeholders and may differ from the plugin for text, variables, grids and vectors.

## From selection to code

Select a frame, component, group, or individual layer. Copy the output into an existing app or download a starter project with the code and image assets.

[![A Figma frame beside its generated React JSX. Three 16px circles become size-4 elements and the 8px gap becomes gap-2.](assets/readme-output.png)](https://figma-to-code-plugin.vercel.app/#preview)

In this example, the frame’s Auto Layout settings become a flex row in React. With Tailwind’s default spacing scale, changing `gap-2` to `gap-4` doubles the space between the circles from 8px to 16px. The circles stay the same size.

### Try your first export

1. [Install Figma to Code](https://www.figma.com/community/plugin/842128343887142055) and select a small Auto Layout frame, such as a toolbar or card.
2. Run the plugin in **Figma Design**. Choose **Tailwind** and set **Format** to **React (JSX)**. Turn off **Round colors** to keep the exact colors from your design.
3. Check the preview and any conversion warnings. Copy the code, or choose **Download project → Vite** to try it in a standalone React app.

In **Dev Mode**, select a layer and choose a Figma to Code output in the code generation panel. The plugin returns a snippet and any relevant warnings. Open the plugin in Design to adjust export settings, select multiple frames, or download a project.

## Output targets

| Generator       | Code formats                                 | Downloads                                                   |
| --------------- | -------------------------------------------- | ----------------------------------------------------------- |
| HTML            | HTML, React (JSX), Svelte, styled-components | Static HTML, Vite, Next.js, Svelte, styled-components       |
| Tailwind CSS    | HTML, React (JSX), Twig                      | Static HTML, Vite, Next.js, Twig                            |
| Flutter         | Snippet, stateless widget, full app          | Dart source, `pubspec.yaml`, assets, setup instructions     |
| SwiftUI         | Snippet, `View` struct, preview              | iOS Xcode project with an asset catalog                     |
| Jetpack Compose | Snippet, composable, full screen             | Android Gradle project with a launch activity and drawables |

**Copy** uses the format you see in the plugin. **Download** generates the code again for the project you choose. For example, a Vite download uses JSX even if you were viewing HTML.

### Export settings

- **Tailwind** supports v3 and v4. Keep exact values or round spacing and colors to nearby tokens. Enter `tw-` in v3 for `tw-flex`, or `tw` in v4 for `tw:flex`.
- **HTML and Tailwind** can include layer names in classes and embed supported vectors as SVG. In HTML, enable **Embed Images** to include images as Base64.
- Enable **Color Variables** to use supported Figma color bindings in HTML, Tailwind, and Flutter. Check the generated names against your project’s theme.

<details>
<summary><strong>Project requirements and offline previews</strong></summary>

- **Tailwind HTML and Twig** downloads include an offline `index.html` preview with inline CSS. The generated `tailwind.html` or `index.twig` loads the Tailwind browser compiler from a CDN. Register any `<twig:…>` components in your Symfony application.
- **Flutter** exports require Flutter 3.47 or later and use [`material_ui`](packages/backend/src/flutter/flutterMaterial.ts). Grid layouts also use `flutter_layout_grid`. For overlapping Auto Layout layers, copy the companion `figma_layer_stack.dart` file with the snippet. Widget and full-app exports include the helper inline.
- **SwiftUI** downloads target iOS 16 or later. Open `FigmaExport.xcodeproj` in Xcode and run the `FigmaExport` scheme on a simulator.
- **Compose** downloads use JDK 17 and Android SDK 37.2. Open the folder in Android Studio or run `./gradlew assembleDebug` on macOS or Linux, or `gradlew.bat assembleDebug` on Windows. Grid layouts use the experimental Compose Foundation Grid API.

</details>

## Export responsive variants

Design each layout in a separate frame. Give the frames the same name followed by `@` and a distinct width in pixels, then **select the frames together**. For example, use `Catalog @ 360`, `Catalog @ 768`, and `Catalog @ 1200`.

![Catalog layouts at three parent widths. One column below 768px, two from 768px to 1199px, and three from 1200px.](assets/readme-responsive.png)

The export switches layouts based on the **parent’s width**. An 800px panel on a 1440px screen uses the two-column frame. The smallest frame is the fallback, so the one-column layout also appears below 360px.

All five generators support this convention. Each variant has its own view. If a control should keep its state when the layout changes, store that state in a shared parent.

## What to review before shipping

The plugin translates layout and appearance, including Auto Layout, grid tracks and spans, typography, fills, borders, and supported effects. Start with one reusable section so you can compare it with the original and fit it into your component library.

- **Check the result on the target platform.** The plugin preview uses HTML, including for native exports. Verify fonts, line breaks, clipping, masks, and effects in the browser, simulator, or device where the code will run.
- **Add behavior and accessibility.** A frame that looks like a button still needs the right control type, label, focus behavior, and action. Connect your own data, navigation, and state.
- **Integrate changes yourself.** The plugin does not read your repository, map layers to existing components, or synchronize future edits.

The plugin flags some approximations and unsupported layers. See [known gaps](KNOWN_GAPS.md) for details by platform.

The plugin counts nested layers toward its [4,000-layer limit](packages/backend/src/common/selectionSize.ts). Above [1,200 layers](packages/backend/src/code.ts), it skips the preview and palette but still generates code. [Downloads](apps/plugin/plugin-src/downloadProject.ts) allow up to 25 MiB of exported image data and a 10 MiB ZIP.

## Privacy model

The plugin reads your selection through Figma’s Plugin API and converts it in memory using TypeScript. It requires no separate account, calls no AI service, and sends no telemetry. The [plugin manifest](manifest.json) declares no additional permissions and allows no network domains.

```json
{
  "permissions": [],
  "networkAccess": {
    "allowedDomains": ["none"]
  }
}
```

This restriction applies to the plugin. Figma handles your files under its own policies. Downloaded projects run independently and may fetch dependencies or load scripts. The [website demo](https://figma-to-code-plugin.vercel.app/#preview) uses built-in samples. [Read more about privacy](https://figma-to-code-plugin.vercel.app/privacy).

## How conversion works

![The Plugin API reads a frame with three circles. The plugin builds a shared layer tree in memory, then a generator returns code and warnings.](assets/readme-architecture.png)

The [layer reader](packages/backend/src/altNodes/jsonNodeConversion.ts) pairs each exported layer with its Figma node. In the [three-circle example](#from-selection-to-code), the resulting [tree](packages/backend/src/normalizedNode.ts) has one frame and three children. The frame owns the alignment and spacing. Each circle owns its size and fill.

### One layer tree, five generators

[`renderSelection()`](packages/backend/src/common/retrieveUI/convertToCode.ts) checks for unsupported features and calls the generator selected by `settings.framework`. Each row below shows what a different generator does with the same `itemSpacing = 8` value.

![Flow from one normalized frame through one selected generator to a common result. HTML emits gap: 8px, Tailwind emits gap-2, Flutter and SwiftUI use spacing: 8, and Compose uses spacedBy with 8.dp.](assets/readme-generators.png)

**Generator entry points** · [HTML](packages/backend/src/html/htmlMain.ts) · [Tailwind](packages/backend/src/tailwind/tailwindMain.ts) · [Flutter](packages/backend/src/flutter/flutterMain.ts) · [SwiftUI](packages/backend/src/swiftui/swiftuiMain.ts) · [Compose](packages/backend/src/compose/composeMain.ts)

Every branch returns `code`, `files`, `textStyles`, and `diagnostics`. Some modes also return `project` metadata for [packaging starter projects](apps/plugin/plugin-src/downloadProject.ts).

### Trace a Tailwind export

Follow the numbered files from a selection change in Design Mode to the function that emits `gap-2`.

![Six files on the path from the plugin controller to Tailwind’s Auto Layout rules, alongside the functions each file defines.](assets/readme-internals.png)

[1. Controller](apps/plugin/plugin-src/code.ts) → [2. Conversion](packages/backend/src/code.ts) → [3. Layer reader](packages/backend/src/altNodes/jsonNodeConversion.ts) → [4. Target selection](packages/backend/src/common/retrieveUI/convertToCode.ts) → [5. Frame builder](packages/backend/src/tailwind/tailwindMain.ts) → [6. Auto Layout](packages/backend/src/tailwind/builderImpl/tailwindAutoLayout.ts)

To change **when** Tailwind emits a gap, edit `getGap()` in step 6. To change **which utility** represents a pixel value, start with [`pxToLayoutSize()`](packages/backend/src/tailwind/conversionTables.ts). The [spacing scale](packages/backend/src/tailwind/tailwindConfig.ts) maps 8px to `2` at the default 16px base size.

In Design Mode, [`run()`](packages/backend/src/code.ts) sends results and warnings through [the message bridge](packages/backend/src/messaging.ts) to the [plugin iframe](apps/plugin/ui-src/App.tsx). [Dev Mode](apps/plugin/plugin-src/codegen.ts) calls the renderer directly. The [website demo](apps/web/app/sampleSelection.ts) starts with built-in layer trees and runs the same generators in the browser.

## Local development

Use **Node.js 24.x** and **pnpm 11**. From the repository root, install dependencies and start the plugin watchers and website together.

```sh
pnpm install
pnpm dev
```

The website runs at <http://localhost:3000>. To work only on the plugin, run `pnpm --filter plugin dev` in place of `pnpm dev`.

Once the plugin builds, open Figma Desktop and choose **Plugins → Development → Import plugin from manifest**. Select the [`manifest.json`](manifest.json) at the repository root.

### Repository structure

| Path                                       | Responsibility                                                    |
| ------------------------------------------ | ----------------------------------------------------------------- |
| [`apps/plugin`](apps/plugin)               | Figma controller, Dev Mode integration, and iframe entry point    |
| [`apps/web`](apps/web)                     | Next.js website and interactive demo                              |
| [`packages/backend`](packages/backend)     | Layer normalization, generators, diagnostics, and project exports |
| [`packages/plugin-ui`](packages/plugin-ui) | React components shared by the plugin and demo                    |
| [`packages/types`](packages/types)         | Settings, messages, previews, and generated file types            |
| [`packages/tsconfig`](packages/tsconfig)   | Shared TypeScript configuration                                   |

### Checks

```sh
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
```

Run the browser tests separately after building. The first command installs Chromium for Playwright.

```sh
pnpm --filter plugin exec playwright-core install --only-shell chromium
pnpm --filter plugin test:browser
```

See the [CI workflow](.github/workflows/test.yml) for the Flutter, SwiftUI, and Android checks. Run `pnpm format` to apply formatting. To regenerate the README and social images after editing their SVG sources, run `node scripts/render-readme-header.mjs` with Chromium installed.

## Contributing and support

[Report a bug](https://github.com/bernaferrari/FigmaToCode/issues/new) with the smallest selection that reproduces it, the target and format, and what you expected to see. Include the generated snippet and any warnings. Remove private design content before posting.

For a pull request, add a regression test that shows the difference your change makes. The [conversion tests](packages/backend/src/conversion.test.ts) include examples of small Figma fixtures that exercise the full path from a layer to generated code.

Figma to Code is free software under the [GNU General Public License v3](LICENSE).
