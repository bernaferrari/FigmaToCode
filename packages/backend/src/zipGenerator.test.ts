import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  extractProjectImageNodeIds,
  generateProjectZip,
  replaceProjectImagePlaceholders,
} from "./zipGenerator";
import type { ProjectImage } from "./zipGenerator";

const image: ProjectImage = {
  bytes: new Uint8Array([1, 2, 3]),
  name: "hero-12-34.png",
  nodeId: "12:34",
};
const prefix = "__FIGMA_ASSET_zip_test_";
const placeholder = `${prefix}12%3A34__`;

const unzipProject = (zip: Uint8Array) => {
  const files = unzipSync(zip);
  return {
    files,
    text: (path: string) => strFromU8(files[path]),
    json: <T>(path: string) => JSON.parse(strFromU8(files[path])) as T,
  };
};

describe("project image references", () => {
  it("keeps literal placeholder text when resolving a download's own image references", () => {
    const prefix = "__FIGMA_ASSET_download_";
    const literal = "__FIGMA_IMAGE_guide__";
    const code = `<img src="${prefix}12%3A34__"><div>${literal}</div>`;
    expect([...extractProjectImageNodeIds(code, prefix)]).toEqual(["12:34"]);
    expect(replaceProjectImagePlaceholders(code, [image], "html", prefix)).toBe(
      `<img src="images/hero-12-34.png"><div>${literal}</div>`,
    );
  });
  it("extracts and deduplicates encoded Figma node IDs", () => {
    expect([
      ...extractProjectImageNodeIds(
        `<img src="${placeholder}">${placeholder}`,
        prefix,
      ),
    ]).toEqual(["12:34"]);
  });

  it("uses AssetImage for Flutter assets", () => {
    expect(
      replaceProjectImagePlaceholders(
        `DecorationImage(image: NetworkImage("${placeholder}"))`,
        [image],
        "flutter",
        prefix,
      ),
    ).toBe(
      'DecorationImage(image: AssetImage("assets/images/hero-12-34.png"))',
    );
  });

  it.each([
    ["html", "images/hero-12-34.png"],
    ["twig", "images/hero-12-34.png"],
    ["nextjs", "/images/hero-12-34.png"],
    ["vite", "/images/hero-12-34.png"],
    ["svelte", "/images/hero-12-34.png"],
    ["styled-components", "/images/hero-12-34.png"],
    ["swiftui", "hero-12-34"],
    ["compose", "figma_hero_12_34"],
  ] as const)("resolves %s image paths", (format, expectedPath) => {
    expect(
      replaceProjectImagePlaceholders(
        `Image("${placeholder}")`,
        [image],
        format,
        prefix,
      ),
    ).toBe(`Image("${expectedPath}")`);
  });

  it("fails instead of substituting an unrelated image", () => {
    expect(() =>
      replaceProjectImagePlaceholders(
        `<img src="${placeholder}">`,
        [],
        "html",
        prefix,
      ),
    ).toThrow("Missing exported image for Figma node 12:34");
  });
});

describe("generated project archives", () => {
  it("includes a dependency-free preview in static Tailwind downloads", () => {
    const archive = unzipProject(
      generateProjectZip(
        '<div class="p-2"></div>',
        "Tailwind",
        [],
        "html",
        "example",
        { useTailwind4: true, offlineHtml: '<div style="padding:8px"></div>' },
      ),
    );
    expect(archive.text("example/index.html")).toContain('style="padding:8px"');
    expect(archive.text("example/index.html")).not.toContain("<script");
    expect(archive.text("example/tailwind.html")).toContain('class="p-2"');
    expect(archive.text("example/tailwind.html")).toContain(
      "@tailwindcss/browser@",
    );
  });

  it("preserves Twig source alongside a separate offline preview", () => {
    const archive = unzipProject(
      generateProjectZip(
        '<img class="w-4" src="images/hero-12-34.png">{{ title }}',
        "Tailwind",
        [image],
        "twig",
        "example",
        {
          useTailwind4: true,
          offlineHtml: '<img src="images/hero-12-34.png">',
        },
      ),
    );
    expect(archive.text("example/index.twig")).toContain("{{ title }}");
    expect(archive.text("example/index.html")).not.toContain("<script");
    expect(archive.files["example/images/hero-12-34.png"]).toEqual(image.bytes);
  });

  it("uses the original Svelte and styled-components source in their starters", () => {
    const svelte = unzipProject(
      generateProjectZip("<p>Hello</p>", "HTML", [], "svelte"),
    );
    expect(svelte.text("src/main.ts")).toContain(
      'import App from "./App.svelte"',
    );
    expect(svelte.text("src/App.svelte")).toContain("<p>Hello</p>");
    expect(svelte.text("vite.config.ts")).toContain(
      "@sveltejs/vite-plugin-svelte",
    );
    const styled = unzipProject(
      generateProjectZip(
        'import styled from "styled-components";\nexport const Banner = () => <p>Hello</p>;',
        "HTML",
        [],
        "styled-components",
      ),
    );
    expect(styled.text("src/App.tsx")).toContain("export default Banner");
    expect(styled.text("package.json")).toContain('"styled-components"');
  });

  it("wires the selected Compose screen into an Android starter", () => {
    const archive = unzipProject(
      generateProjectZip(
        "@Composable\nfun PanelScreen() {}",
        "Compose",
        [],
        "compose",
      ),
    );
    expect(archive.text("src/main/kotlin/MainActivity.kt")).toContain(
      "MaterialTheme { PanelScreen() }",
    );
    expect(archive.text("src/main/kotlin/GeneratedScreen.kt")).toContain(
      "package local.figma.exported",
    );
    expect(archive.text("src/main/AndroidManifest.xml")).toContain(
      'android:name=".MainActivity"',
    );
    expect(archive.text("gradle.properties")).toContain(
      "org.gradle.jvmargs=-Xmx2g",
    );
    expect(archive.text("gradlew")).toMatch(/^#!\/bin\/sh/);
    expect(archive.text("gradle/wrapper/gradle-wrapper.properties")).toMatch(
      /distributionSha256Sum=[a-f0-9]{64}/,
    );
    expect(
      archive.files["gradle/wrapper/gradle-wrapper.jar"].slice(0, 4),
    ).toEqual(Uint8Array.of(0x50, 0x4b, 0x03, 0x04));
  });
  it("adds the layout engine only to Flutter projects that import it", () => {
    const grid =
      "import 'package:flutter_layout_grid/flutter_layout_grid.dart';";
    const manifest = (code: string) =>
      unzipProject(
        generateProjectZip(code, "Flutter", [], "flutter", "sample"),
      ).text("pubspec.yaml");
    expect(manifest(grid)).toContain("  flutter_layout_grid: ^2.0.8");
    expect(manifest("void main() {}")).not.toContain("flutter_layout_grid");
  });
  it("declares the standalone Material package and SDK requirements in Flutter projects", () => {
    const project = unzipProject(
      generateProjectZip(
        "import 'package:material_ui/material_ui.dart';",
        "Flutter",
        [],
        "flutter",
        "sample",
      ),
    );
    expect(project.text("pubspec.yaml")).toContain('  sdk: "^3.13.0"');
    expect(project.text("pubspec.yaml")).toContain('  flutter: ">=3.47.0"');
    expect(project.text("pubspec.yaml")).toContain("  material_ui: ^1.12.0");
    expect(project.text("README.md")).toContain("Flutter 3.47.0 or later");
  });
  it.each([
    ["Flutter", "app_flutter"],
    ["Flutter Test", "app_flutter_test"],
    ["Material UI", "app_material_ui"],
    ["Flutter Layout Grid", "app_flutter_layout_grid"],
    ["Class", "app_class"],
    ["Collection", "app_collection"],
    ["123 Panel", "app_123_panel"],
    ["Home Screen", "home_screen"],
  ])(
    "uses a buildable Flutter package name for a layer named %s",
    (name, expectedName) => {
      const project = unzipProject(
        generateProjectZip(
          "import 'package:material_ui/material_ui.dart';",
          "Flutter",
          [],
          "flutter",
          name,
        ),
      );
      expect(
        project.text("pubspec.yaml").startsWith("name: " + expectedName + "\n"),
      ).toBe(true);
      expect(project.text("README.md")).toContain(
        "--project-name " + expectedName + " .",
      );
    },
  );

  it("creates a self-contained HTML project", () => {
    const project = unzipProject(
      generateProjectZip(
        '<img src="images/hero-12-34.png">',
        "HTML",
        [image],
        "html",
        "landing-page",
      ),
    );

    expect(project.text("landing-page/index.html")).toContain(
      '<img src="images/hero-12-34.png">',
    );
    expect(project.files["landing-page/images/hero-12-34.png"]).toEqual(
      image.bytes,
    );
    expect(project.text("landing-page/README.md")).toContain(
      "This export has no runtime dependencies and works offline.",
    );
  });

  it("creates Vite and Next.js projects with current, reproducible manifests", () => {
    const jsx = '<div className="p-4" style={{ color: "red" }}>Hello</div>';
    const vite = unzipProject(
      generateProjectZip(jsx, "Tailwind", [image], "vite", "dashboard"),
    );
    const next = unzipProject(
      generateProjectZip(jsx, "Tailwind", [image], "nextjs", "dashboard"),
    );

    expect(vite.text("src/App.tsx")).toContain(jsx);
    expect(vite.text("src/App.tsx")).not.toContain('style="');
    expect(vite.text("package.json")).not.toContain('"latest"');
    expect(vite.files["public/images/hero-12-34.png"]).toEqual(image.bytes);

    expect(next.text("app/page.tsx")).toContain(jsx);
    expect(next.text("package.json")).not.toContain('"latest"');
    expect(next.files["postcss.config.mjs"]).toBeDefined();
    expect(next.files["public/images/hero-12-34.png"]).toEqual(image.bytes);

    const vitePackage = vite.json<{
      engines: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
      scripts: Record<string, string>;
    }>("package.json");
    expect(vitePackage.engines).toEqual({ node: ">=24", pnpm: "^11" });
    expect(vitePackage.dependencies).toMatchObject({
      react: "^19.3.1",
      "react-dom": "^19.3.1",
    });
    expect(vitePackage.devDependencies).toMatchObject({
      "@tailwindcss/vite": "^4.3.5",
      "@vitejs/plugin-react": "^6.3.0",
      tailwindcss: "4.3.5",
      typescript: "^7.0.2",
      vite: "^8.4.0",
    });
    expect(vitePackage.scripts.typecheck).toBe("tsc --noEmit");
    expect(vite.text("README.md")).toContain("pnpm typecheck");
    expect(vite.text("tsconfig.json")).toContain('"vite/client"');

    const nextPackage = next.json<{
      engines: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
      scripts: Record<string, string>;
    }>("package.json");
    expect(nextPackage.engines).toEqual({ node: ">=24", pnpm: "^11" });
    expect(nextPackage.dependencies).toMatchObject({
      next: "^16.4.6",
      react: "^19.3.1",
      "react-dom": "^19.3.1",
    });
    expect(nextPackage.devDependencies).toMatchObject({
      "@tailwindcss/postcss": "^4.3.5",
      "@types/node": "^26.6.11",
      postcss: "^8.5.34",
      tailwindcss: "4.3.5",
      typescript: "^7.0.2",
    });
    expect(nextPackage.scripts.typecheck).toBe("tsc --noEmit");
    expect(next.text("README.md")).toContain("pnpm build");
    expect(next.text("pnpm-workspace.yaml")).toContain("sharp: true");
    expect(next.text("tsconfig.json")).toContain('"jsx": "react-jsx"');
    expect(next.text("tsconfig.json")).toContain(".next/dev/types/**/*.ts");
  });

  function prefixedProject(
    format: "vite" | "nextjs" | "html",
    useTailwind4: boolean,
  ) {
    return unzipProject(
      generateProjectZip("", "Tailwind", [], format, "sample", {
        useTailwind4,
        customTailwindPrefix: "tw-",
      }),
    );
  }

  it("loads prefixed v4 CSS for every web starter", () => {
    const css = '@import "tailwindcss" prefix(tw)';
    expect(prefixedProject("html", true).text("sample/index.html")).toContain(
      css,
    );
    expect(prefixedProject("nextjs", true).text("app/globals.css")).toContain(
      css,
    );
    const vite = prefixedProject("vite", true);
    expect(vite.text("src/index.css")).toContain(css);
    expect(vite.text("vite.config.ts")).toContain("@tailwindcss/vite");
  });

  it("configures the v3 browser compiler with the same prefix", () => {
    expect(prefixedProject("html", false).text("sample/index.html")).toContain(
      'tailwind.config = { prefix: "tw-" }',
    );
  });

  it.each([
    ["vite", "src/index.css"],
    ["nextjs", "app/globals.css"],
  ] as const)("builds %s with the selected v3 prefix", (format, cssPath) => {
    const project = prefixedProject(format, false);
    expect(project.text(cssPath)).toContain("@tailwind utilities;");
    expect(project.text("tailwind.config.cjs")).toContain('"prefix": "tw-"');
    expect(project.text("postcss.config.mjs")).toContain('"tailwindcss"');
    expect(
      project.json<{ devDependencies: { tailwindcss: string } }>("package.json")
        .devDependencies.tailwindcss,
    ).toMatch(/^3\./);
  });

  it("creates Flutter and SwiftUI asset structures referenced by source", () => {
    const flutter = unzipProject(
      generateProjectZip(
        'const AssetImage("assets/images/hero-12-34.png")',
        "Flutter",
        [image],
        "flutter",
        "mobile-app",
      ),
    );
    const swiftui = unzipProject(
      generateProjectZip(
        'Image("hero-12-34")',
        "SwiftUI",
        [image],
        "swiftui",
        "mobile-app",
      ),
    );

    expect(flutter.text("lib/main.dart")).toContain(
      'AssetImage("assets/images/hero-12-34.png")',
    );
    expect(flutter.text("pubspec.yaml")).toContain("- assets/images/");
    expect(flutter.files["assets/images/hero-12-34.png"]).toEqual(image.bytes);
    expect(flutter.text("README.md")).toContain("flutter pub get");

    expect(swiftui.text("mobile-app/ContentView.swift")).toContain(
      'Image("hero-12-34")',
    );
    expect(swiftui.text("mobile-app/FigmaExportApp.swift")).toContain(
      "WindowGroup { ContentView() }",
    );
    expect(
      swiftui.text("mobile-app/FigmaExport.xcodeproj/project.pbxproj"),
    ).toContain("PBXResourcesBuildPhase");
    expect(
      swiftui.files[
        "mobile-app/Assets.xcassets/hero-12-34.imageset/hero-12-34.png"
      ],
    ).toEqual(image.bytes);
    expect(
      swiftui.text(
        "mobile-app/Assets.xcassets/hero-12-34.imageset/Contents.json",
      ),
    ).toContain('"filename": "hero-12-34.png"');
    expect(swiftui.text("mobile-app/README.md")).toContain(
      "Review previews, accessibility labels, dynamic type",
    );
  });
});

it("starts plain React at the same origin as standalone HTML and respects Tailwind image dimensions", () => {
  const vite = unzipProject(generateProjectZip("", "HTML", [], "vite"));
  expect(vite.text("src/main.tsx")).toContain('import "./index.css"');
  expect(vite.text("src/index.css")).toContain("margin: 0");
  for (const [format, file] of [
    ["vite", "src/index.css"],
    ["nextjs", "app/globals.css"],
    ["html", "sample/index.html"],
  ] as const) {
    expect(
      unzipProject(
        generateProjectZip("", "Tailwind", [], format, "sample"),
      ).text(file),
    ).not.toMatch(/img\s*\{[^}]*height:\s*auto/);
  }
});

it.each([
  ["vite", "src/index.css"],
  ["nextjs", "app/globals.css"],
  ["html", "sample/index.html"],
] as const)(
  "applies the chosen Tailwind root font size in %s downloads",
  (format, file) => {
    const project = unzipProject(
      generateProjectZip("", "Tailwind", [], format, "sample", {
        useTailwind4: true,
        baseFontSize: 14,
      }),
    );
    expect(project.text(file)).toContain("html { font-size: 14px; }");
  },
);

it.each([
  ["vite", "src/index.css"],
  ["nextjs", "app/globals.css"],
  ["html", "sample/tailwind.html"],
  ["twig", "sample/index.twig"],
] as const)(
  "writes the matching v4 spacing into %s, including prefixed projects",
  (format, file) => {
    const css = (tailwindSpacing: string, useTailwind4 = true) =>
      unzipProject(
        generateProjectZip("", "Tailwind", [], format, "sample", {
          useTailwind4,
          baseFontSize: 14,
          tailwindSpacing,
          customTailwindPrefix: "tw",
          offlineHtml: "<div></div>",
        }),
      ).text(file);
    const custom = css("0.5rem");
    expect(custom).toContain(
      '@import "tailwindcss" prefix(tw);\n@theme { --spacing: 0.5rem; }',
    );
    expect(custom).toContain("html { font-size: 14px; }");
    expect(css("8px")).toContain("--spacing: 8px;");
    expect(css("8px", false)).not.toContain("--spacing");
    expect(css("")).not.toContain("@theme");
    expect(css("8px; color: red")).not.toContain("@theme");
  },
);
