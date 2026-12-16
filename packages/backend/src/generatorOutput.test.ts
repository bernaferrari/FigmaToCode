import { describe, expect, it } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { convertToCode } from "./common/retrieveUI/convertToCode";

const settings = { ...defaultPluginSettings, useColorVariables: false };
const box = { x: 0, y: 0, width: 100, height: 70 };
const absoluteTransform: Transform = [
  [1, 0, 0],
  [0, 1, 0],
];
const black = { type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 1 };
const child = (id: string, name: string) => ({
  type: "RECTANGLE",
  id,
  name,
  absoluteBoundingBox: box,
  opacity: 0.2,
  fills: [black],
});

function selection(
  type: "FRAME" | "SECTION",
  name: string,
  layoutMode = "NONE",
) {
  const children = [child("1:2", "Price-tag"), child("1:3", "Price tag")];
  const doc = {
    id: "1:1",
    type,
    name,
    absoluteBoundingBox: box,
    children,
    layoutMode,
    itemSpacing: 8,
  };
  const layer = {
    ...doc,
    ...box,
    absoluteTransform,
    children: children.map((item) => ({ ...item, ...box, absoluteTransform })),
    exportAsync: async () => ({ document: structuredClone(doc) }),
  };
  return nodesToJSON([layer as unknown as SceneNode], settings);
}

describe("generated framework syntax", () => {
  it.each(["snippet", "composable", "screen"] as const)(
    "emits named Row arguments and sibling statements in Compose %s output",
    async (composeGenerationMode) => {
      const nodes = await selection("FRAME", "Cart", "HORIZONTAL");
      const code = await convertToCode(nodes, {
        ...settings,
        framework: "Compose",
        composeGenerationMode,
      });
      expect(code).toContain(
        "horizontalArrangement = Arrangement.Absolute.spacedBy(8.dp, AbsoluteAlignment.Left)",
      );
      expect(code).toContain("verticalAlignment = Alignment.Top");
      expect(code).toContain("Modifier.alpha(0.20f)");
      expect(code).not.toMatch(/(?:\)|\}),\s*(?:Box|Spacer)\(/);
    },
  );

  it("keeps multiline design text and Kotlin interpolation markers literal", async () => {
    const characters = 'Total $price\n""" \\f\f';
    const doc = {
      id: "2:1",
      type: "TEXT",
      name: "Caption",
      absoluteBoundingBox: box,
      characters,
    };
    const nodes = await nodesToJSON(
      [
        {
          ...doc,
          ...box,
          absoluteTransform,
          exportAsync: async () => ({ document: structuredClone(doc) }),
          getStyledTextSegments: () => [],
        } as unknown as SceneNode,
      ],
      settings,
    );
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(code).toContain(
      String.raw`text = "Total \$price\n\"\"\" \\f\u000c"`,
    );
  });

  it("uses vertical arrangement and alignment for Columns", async () => {
    const code = await convertToCode(
      await selection("FRAME", "Cart", "VERTICAL"),
      { ...settings, framework: "Compose" },
    );
    expect(code).toContain(
      "verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.Top)",
    );
    expect(code).toContain("horizontalAlignment = AbsoluteAlignment.Left");
  });

  it("keeps section children and their opacity in each native renderer", async () => {
    const nodes = await selection("SECTION", "Container");
    for (const [framework, opacity] of [
      ["SwiftUI", ".opacity(0.20)"],
      ["Flutter", "opacity: 0.20"],
      ["Compose", "Modifier.alpha(0.20f)"],
    ] as const) {
      const code = await convertToCode(nodes, {
        ...settings,
        framework,
        flutterGenerationMode: "fullApp",
      });
      expect(code.split(opacity)).toHaveLength(3);
    }
  });

  it.each([
    ["snippet", "// Requires material_ui: ^1.12.0\n// "],
    ["stateless", ""],
    ["fullApp", ""],
  ] as const)(
    "uses the standalone Material package in %s mode",
    async (flutterGenerationMode, prefix) => {
      const code = await convertToCode(
        await selection("SECTION", "Container"),
        {
          ...settings,
          framework: "Flutter",
          flutterGenerationMode,
        },
      );
      expect(code).toContain(
        `${prefix}import 'package:material_ui/material_ui.dart';`,
      );
      expect(code).not.toContain("package:flutter/material.dart");
      expect(
        code.includes("class ContainerFigmaView extends StatelessWidget"),
      ).toBe(flutterGenerationMode !== "snippet");
    },
  );

  it("wraps multiple Flutter snippet roots in one widget", async () => {
    const first = await selection("FRAME", "First");
    const second = await selection("FRAME", "Second");
    const code = await convertToCode([...first, ...second], {
      ...settings,
      framework: "Flutter",
      flutterGenerationMode: "snippet",
    });
    expect(code).toMatch(/^Column\(\n  mainAxisSize: MainAxisSize.min,/m);
    expect(code.match(/child: Stack\(/g)).toHaveLength(2);
    expect(code.trimEnd().endsWith(")")).toBe(true);
  });

  it("keeps SwiftUI struct exports usable for framework type names and empty selections", async () => {
    const options = {
      ...settings,
      framework: "SwiftUI",
      swiftUIGenerationMode: "struct",
    } as const;
    const code = await convertToCode(
      await selection("FRAME", "Rectangle"),
      options,
    );
    expect(code).toMatch(/^import SwiftUI\b/);
    expect(code).toContain("struct RectangleFigmaView: View");
    expect(code).toContain("Rectangle()");
    expect(await convertToCode([], options)).toContain("EmptyView()");
    expect(
      await convertToCode([], { ...options, swiftUIGenerationMode: "preview" }),
    ).toContain("EmptyView()");
    expect(
      await convertToCode([], { ...options, swiftUIGenerationMode: "snippet" }),
    ).toBe("");
  });
  it("allocates distinct styled component declarations and references after name sanitization", async () => {
    const nodes = await selection("FRAME", "Styled Pricetag");
    const code = await convertToCode(nodes, {
      ...settings,
      htmlGenerationMode: "styled-components",
    });
    const names = [...code.matchAll(/const (\w+) = styled\./g)].map(
      (match) => match[1],
    );
    expect(names).toHaveLength(3);
    expect(new Set(names).size).toBe(3);
    expect(names).not.toContain("StyledPricetag");
    for (const name of names) expect(code).toMatch(new RegExp(`<${name}\\b`));
    expect(code).toContain("export const StyledPricetag =");
  });
});

it("attaches generated section styles and layer names to the styled elements", async () => {
  const nodes = await selection("SECTION", "Board");
  const code = await convertToCode(nodes, {
    ...settings,
    htmlGenerationMode: "styled-components",
    showLayerNames: true,
  });
  expect(code).toContain('<StyledBoard data-layer="Board">');
  for (const [, name] of code.matchAll(/const (\w+) = styled\./g))
    expect(code).toContain(`<${name} data-layer=`);
  expect(
    await convertToCode(
      nodes.map((node) => ({ ...node, visible: false })),
      { ...settings, htmlGenerationMode: "styled-components" },
    ),
  ).toMatch(/return \(\s*null\s*\)/);
});

describe("REST and plugin parity", () => {
  it.each(["HTML", "Tailwind", "Compose", "SwiftUI", "Flutter"] as const)(
    "renders the same horizontal frame in %s",
    async (framework) => {
      const { readRest } = await import("./altNodes/rest");
      const doc = {
        id: "1:1",
        type: "FRAME",
        name: "Row",
        absoluteBoundingBox: box,
        layoutMode: "HORIZONTAL",
        itemSpacing: 8,
        children: [child("1:2", "Price-tag"), child("1:3", "Price tag")],
      };
      const live = await selection("FRAME", "Row", "HORIZONTAL");
      const options = { ...settings, framework };
      expect(await convertToCode(readRest(doc).nodes, options)).toBe(
        await convertToCode(live, options),
      );
    },
  );
});
