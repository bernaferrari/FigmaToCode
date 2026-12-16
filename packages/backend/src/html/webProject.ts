import type { DownloadProjectFormat, TailwindSettings } from "types";
import type { Zippable } from "fflate";
import { parseTailwindSpacing } from "types/src/tailwindSpacing";
import { tailwindPrefix } from "types/src/tailwindPrefix";
import { toPackageName, encodeText, writeJson } from "../common/projectFiles";

export type WebProjectSettings = Pick<
  TailwindSettings,
  "useTailwind4" | "customTailwindPrefix" | "tailwindSpacing"
> &
  Partial<Pick<TailwindSettings, "baseFontSize">> & {
    offlineHtml?: string;
  };

type WebProjectFormat = Exclude<
  DownloadProjectFormat,
  "flutter" | "swiftui" | "compose"
>;

const GENERATED_PROJECT_ENGINES = {
  node: ">=24",
  pnpm: "^11",
} as const;

const GENERATED_PROJECT_VERSIONS = {
  next: "^16.4.6",
  react: "^19.3.1",
  reactDom: "^19.3.1",
  tailwindcss: "4.3.5",
  tailwindPostcss: "^4.3.5",
  tailwindVite: "^4.3.5",
  postcss: "^8.5.34",
  typesNode: "^26.6.11",
  typesReact: "^19.3.3",
  typesReactDom: "^19.3.0",
  typescript: "^7.0.2",
  vite: "^8.4.0",
  viteReact: "^6.3.0",
  svelte: "^5.59.2",
  viteSvelte: "^7.3.2",
  styledComponents: "^6.7.0",
} as const;

export function webProjectFiles(
  code: string,
  rootDir: string,
  format: WebProjectFormat,
  usesTailwind: boolean,
  tailwindSettings: WebProjectSettings,
  entry?: string,
): Zippable {
  const files: Zippable = {};
  const prefix = tailwindPrefix(tailwindSettings);
  const tailwindV4 = tailwindSettings.useTailwind4;
  const tailwindVersion = tailwindV4
    ? GENERATED_PROJECT_VERSIONS.tailwindcss
    : "3.4.17";
  const spacing = parseTailwindSpacing(tailwindSettings.tailwindSpacing);
  const theme = spacing ? `\n@theme { --spacing: ${spacing.css}; }` : "";
  const tailwindCSS = tailwindV4
    ? `@import "tailwindcss"${prefix ? ` prefix(${prefix})` : ""};${theme}`
    : "@tailwind base;\n@tailwind components;\n@tailwind utilities;";
  const baseCSS = `body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}`;
  const baseSize = tailwindSettings.baseFontSize;
  const rootCSS =
    baseSize && Number.isFinite(baseSize) && baseSize > 0 && baseSize !== 16
      ? `html { font-size: ${baseSize}px; }`
      : "";
  const projectCSS = usesTailwind
    ? [tailwindCSS, rootCSS].filter(Boolean).join("\n")
    : baseCSS;
  if (usesTailwind && (format === "nextjs" || format === "vite")) {
    if (!tailwindV4) {
      files["tailwind.config.cjs"] = encodeText(
        `module.exports = ${JSON.stringify(
          {
            content:
              format === "nextjs"
                ? ["./app/**/*.{js,jsx,ts,tsx}"]
                : ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
            prefix,
          },
          null,
          2,
        )};\n`,
      );
    }
    if (!tailwindV4 || format === "nextjs") {
      const plugin = tailwindV4 ? "@tailwindcss/postcss" : "tailwindcss";
      files["postcss.config.mjs"] = encodeText(
        `export default { plugins: { "${plugin}": {} } };\n`,
      );
    }
  }
  if (format === "html" || format === "twig") {
    writeStaticProject(files, {
      code,
      rootDir,
      format,
      usesTailwind,
      tailwindV4,
      tailwindVersion,
      prefix,
      rootCSS,
      baseCSS,
      tailwindCSS,
      offlineHtml: tailwindSettings.offlineHtml,
    });
  } else if (format === "nextjs") {
    writeNextProject(files, {
      code,
      rootDir,
      packageName: toPackageName(rootDir),
      projectCSS,
      usesTailwind,
      tailwindV4,
      tailwindVersion,
    });
  } else {
    writeViteProject(files, {
      code,
      rootDir,
      packageName: toPackageName(rootDir),
      projectCSS,
      usesTailwind,
      tailwindV4,
      tailwindVersion,
      format,
      entry,
    });
  }
  return files;
}

function writeStaticProject(
  files: Zippable,
  {
    code,
    rootDir,
    format,
    usesTailwind,
    tailwindV4,
    tailwindVersion,
    prefix,
    rootCSS,
    baseCSS,
    tailwindCSS,
    offlineHtml,
  }: {
    code: string;
    rootDir: string;
    format: "html" | "twig";
    usesTailwind: boolean;
    tailwindV4: boolean;
    tailwindVersion: string;
    prefix: string;
    rootCSS: string;
    baseCSS: string;
    tailwindCSS: string;
    offlineHtml?: string;
  },
) {
  const twig = format === "twig";
  let tailwindScript = "";
  if (usesTailwind) {
    tailwindScript = tailwindV4
      ? `<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@${tailwindVersion}"></script>\n    <style type="text/tailwindcss">${tailwindCSS}</style>`
      : `<script src="https://cdn.tailwindcss.com/${tailwindVersion}"></script>\n    <script>tailwind.config = { prefix: ${JSON.stringify(prefix)} };</script>`;
  }
  const staticPage = (markup: string, head: string) =>
    encodeText(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Figma Export</title>
    ${head}
  </head>
  <body>
    ${markup}
  </body>
</html>
`);
  const tailwindHead = [tailwindScript, rootCSS && `<style>${rootCSS}</style>`]
    .filter(Boolean)
    .join("\n    ");
  const hasOfflineTailwind = usesTailwind && offlineHtml != null;
  if (twig) {
    if (!hasOfflineTailwind)
      throw new Error("A Twig export requires an offline HTML preview.");
    files[`${rootDir}/index.twig`] = staticPage(code, tailwindHead);
  } else if (hasOfflineTailwind) {
    files[`${rootDir}/tailwind.html`] = staticPage(code, tailwindHead);
  }
  files[`${rootDir}/index.html`] =
    usesTailwind && !hasOfflineTailwind
      ? staticPage(code, tailwindHead)
      : staticPage(offlineHtml ?? code, `<style>${baseCSS}</style>`);
  files[`${rootDir}/README.md`] = encodeText(`# ${rootDir}

${twig ? "Twig template with a static HTML preview" : "Static HTML"} generated by Figma to Code.

## Preview

Open \`index.html\` directly in a browser, or serve this directory with any static web server:

\`\`\`sh
python3 -m http.server 8080
\`\`\`

Then open <http://localhost:8080>.

Exported images are in \`images/\`.${
    twig
      ? " Open `index.html` for an offline preview. Add `index.twig` and `images/` to your Twig application. When the template contains `<twig:…>` tags, use Symfony UX Twig Component and register the referenced components. The template loads a pinned Tailwind browser release."
      : hasOfflineTailwind
        ? " Open `index.html` for an offline preview with inline CSS. Open `tailwind.html` for the generated Tailwind classes and a pinned browser CDN release."
        : usesTailwind
          ? " Tailwind CSS is loaded from a pinned browser CDN release, so an internet connection is required unless you replace it with a local build setup."
          : " This export has no runtime dependencies and works offline."
  }

## Before shipping

Review document semantics, keyboard behavior, responsive breakpoints, and image alternative text. The export reproduces the selected visual structure but cannot infer your product's behavior or content meaning.
`);
}

interface BundledWebProject {
  code: string;
  rootDir: string;
  packageName: string;
  projectCSS: string;
  usesTailwind: boolean;
  tailwindV4: boolean;
  tailwindVersion: string;
}

function writeNextProject(
  files: Zippable,
  {
    code,
    rootDir,
    packageName,
    projectCSS,
    usesTailwind,
    tailwindV4,
    tailwindVersion,
  }: BundledWebProject,
) {
  files["package.json"] = writeJson({
    name: packageName,
    private: true,
    version: "0.0.1",
    engines: GENERATED_PROJECT_ENGINES,
    scripts: {
      dev: "next dev",
      build: "next build",
      start: "next start",
      typecheck: "tsc --noEmit",
    },
    dependencies: {
      next: GENERATED_PROJECT_VERSIONS.next,
      react: GENERATED_PROJECT_VERSIONS.react,
      "react-dom": GENERATED_PROJECT_VERSIONS.reactDom,
    },
    devDependencies: {
      "@types/node": GENERATED_PROJECT_VERSIONS.typesNode,
      "@types/react": GENERATED_PROJECT_VERSIONS.typesReact,
      "@types/react-dom": GENERATED_PROJECT_VERSIONS.typesReactDom,
      typescript: GENERATED_PROJECT_VERSIONS.typescript,
      ...(usesTailwind
        ? {
            ...(tailwindV4
              ? {
                  "@tailwindcss/postcss":
                    GENERATED_PROJECT_VERSIONS.tailwindPostcss,
                }
              : {}),
            tailwindcss: tailwindVersion,
            postcss: GENERATED_PROJECT_VERSIONS.postcss,
          }
        : {}),
    },
  });

  files["next.config.ts"] = encodeText(`import type { NextConfig } from "next";

const nextConfig: NextConfig = {};

export default nextConfig;
`);
  files["pnpm-workspace.yaml"] = encodeText(`allowBuilds:
  sharp: true
`);

  files["tsconfig.json"] = writeJson({
    compilerOptions: {
      target: "ES2017",
      lib: ["dom", "dom.iterable", "ES6"],
      allowJs: true,
      skipLibCheck: true,
      strict: true,
      noEmit: true,
      esModuleInterop: true,
      module: "esnext",
      moduleResolution: "bundler",
      resolveJsonModule: true,
      isolatedModules: true,
      jsx: "react-jsx",
      incremental: true,
      plugins: [{ name: "next" }],
      paths: { "@/*": ["./*"] },
    },
    include: [
      "next-env.d.ts",
      "**/*.ts",
      "**/*.tsx",
      ".next/types/**/*.ts",
      ".next/dev/types/**/*.ts",
    ],
    exclude: ["node_modules"],
  });

  files["app/globals.css"] = encodeText(projectCSS);

  files["app/layout.tsx"] = encodeText(`import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Figma Export",
  description: "Generated from Figma",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`);

  files["app/page.tsx"] = encodeText(`export default function Page() {
  return (
    <main>
      ${code}
    </main>
  );
}
`);
  files["README.md"] = encodeText(
    `# ${rootDir}

Next.js project generated by Figma to Code.

## Requirements

- Node.js >=24
- pnpm ^11

## Run the project

\`\`\`sh
pnpm install
pnpm dev
\`\`\`

Open <http://localhost:3000>. The generated UI is in \`app/page.tsx\`, global styles are in \`app/globals.css\`, and exported images are in \`public/images/\`.

The included \`pnpm-workspace.yaml\` permits only Next.js's \`sharp\` dependency to run its install script.

## Validate a production build

\`\`\`sh
pnpm typecheck
pnpm build
pnpm start
\`\`\`

## Before shipping

Review server/client component boundaries, metadata, responsive behavior, accessibility, data loading, and interactions. This export is intentionally dependency-light and does not invent application logic.
`,
  );
  files[".gitignore"] = encodeText(`node_modules/
.next/
out/
.env*
!.env.example
`);
}

function writeViteProject(
  files: Zippable,
  {
    code,
    rootDir,
    packageName,
    projectCSS,
    usesTailwind,
    tailwindV4,
    tailwindVersion,
    format,
    entry,
  }: BundledWebProject & {
    format: "vite" | "svelte" | "styled-components";
    entry?: string;
  },
) {
  const svelte = format === "svelte";
  const styled = format === "styled-components";
  const componentName = styled
    ? (entry ?? code.match(/^export const ([A-Za-z_$][\w$]*) = /m)?.[1])
    : undefined;
  if (styled && !componentName)
    throw new Error(
      "The styled-components export has no component entry point.",
    );
  files["package.json"] = writeJson({
    name: packageName,
    private: true,
    version: "0.0.1",
    type: "module",
    engines: GENERATED_PROJECT_ENGINES,
    scripts: {
      dev: "vite",
      build: "vite build",
      preview: "vite preview",
      ...(!svelte && { typecheck: "tsc --noEmit" }),
    },
    dependencies: svelte
      ? { svelte: GENERATED_PROJECT_VERSIONS.svelte }
      : {
          react: GENERATED_PROJECT_VERSIONS.react,
          "react-dom": GENERATED_PROJECT_VERSIONS.reactDom,
          ...(styled && {
            "styled-components": GENERATED_PROJECT_VERSIONS.styledComponents,
          }),
        },
    devDependencies: {
      ...(svelte
        ? {
            "@sveltejs/vite-plugin-svelte":
              GENERATED_PROJECT_VERSIONS.viteSvelte,
          }
        : {
            "@types/react": GENERATED_PROJECT_VERSIONS.typesReact,
            "@types/react-dom": GENERATED_PROJECT_VERSIONS.typesReactDom,
            "@vitejs/plugin-react": GENERATED_PROJECT_VERSIONS.viteReact,
          }),
      typescript: GENERATED_PROJECT_VERSIONS.typescript,
      vite: GENERATED_PROJECT_VERSIONS.vite,
      ...(usesTailwind
        ? {
            ...(tailwindV4
              ? {
                  "@tailwindcss/vite": GENERATED_PROJECT_VERSIONS.tailwindVite,
                }
              : { postcss: GENERATED_PROJECT_VERSIONS.postcss }),
            tailwindcss: tailwindVersion,
          }
        : {}),
    },
  });

  files["index.html"] = encodeText(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Figma Export</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.${svelte ? "ts" : "tsx"}"></script>
  </body>
</html>
`);

  if (svelte) {
    files["src/main.ts"] = encodeText(`import { mount } from "svelte";
import App from "./App.svelte";
import "./index.css";

mount(App, { target: document.getElementById("root")! });
`);
    files["src/App.svelte"] = encodeText(code);
  } else {
    files["src/main.tsx"] = encodeText(`import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
`);

    files["src/App.tsx"] = encodeText(
      styled
        ? `${code}\n\nexport default ${componentName};\n`
        : `export default function App() {
  return (
    <main>
      ${code}
    </main>
  );
}
`,
    );
  }

  files["vite.config.ts"] = encodeText(
    svelte
      ? `import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

export default defineConfig({ plugins: [svelte()] });
`
      : usesTailwind && tailwindV4
        ? `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
});
`
        : `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
});
`,
  );

  files["tsconfig.json"] = writeJson({
    compilerOptions: {
      jsx: "react-jsx",
      moduleResolution: "bundler",
      target: "ES2020",
      module: "ESNext",
      strict: true,
      skipLibCheck: true,
      resolveJsonModule: true,
      isolatedModules: true,
      noEmit: true,
      types: ["vite/client"],
    },
    include: ["src"],
  });

  files["src/index.css"] = encodeText(projectCSS);

  files["README.md"] = encodeText(
    `# ${rootDir}

Vite and ${svelte ? "Svelte" : styled ? "React with styled-components" : "React"} project generated by Figma to Code.

## Requirements

- Node.js >=24
- pnpm ^11

## Run the project

\`\`\`sh
pnpm install
pnpm dev
\`\`\`

Open the URL printed by Vite. The generated UI is in \`src/App.${svelte ? "svelte" : "tsx"}\`${
      usesTailwind ? ", Tailwind CSS is loaded from `src/index.css`," : ""
    } and exported images are in \`public/images/\`.

## Validate a production build

\`\`\`sh
${svelte ? "" : "pnpm typecheck\n"}pnpm build
pnpm preview
\`\`\`

## Before shipping

Review component boundaries, responsive behavior, accessibility, state management, data loading, and interactions. This export is intentionally dependency-light and does not invent application logic.
`,
  );
  files[".gitignore"] = encodeText(`node_modules/
dist/
.env*
!.env.example
`);
}
