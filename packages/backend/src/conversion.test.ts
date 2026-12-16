import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import {
  convertToCode,
  renderSelection,
} from "./common/retrieveUI/convertToCode";
import { generateHTMLPreview, htmlMain } from "./html/htmlMain";
import {
  createPreviewImageLoader,
  exportImageFillAsPNG,
  removeScratchImages,
} from "./common/images";
import { collectLayerSolidColors } from "./common/retrieveUI/retrieveColors";

const settings = { ...defaultPluginSettings, useColorVariables: false };
const box = { x: 10, y: 20, width: 120, height: 40 };
const solid = { type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 1 };
const style = {
  fontName: { family: "Inter", style: "Regular" },
  fontSize: 16,
  fontWeight: 400,
  letterSpacing: { unit: "PIXELS", value: 0 },
  lineHeight: { unit: "AUTO" },
  textCase: "ORIGINAL",
  textDecoration: "NONE",
  fills: [solid],
  openTypeFeatures: {},
  textAutoResize: "NONE",
  textAlignHorizontal: "LEFT",
  textAlignVertical: "TOP",
};

// Fixtures implement the Figma calls the reader uses. Generators see only the
// result of the real normalization step, including parent links and segments.
function liveLayer<
  T extends {
    id: string;
    name: string;
    type: string;
    absoluteBoundingBox: typeof box;
  },
>(doc: T) {
  return {
    ...doc,
    absoluteTransform: [
      [1, 0, doc.absoluteBoundingBox.x],
      [0, 1, doc.absoluteBoundingBox.y],
    ],
    width: doc.absoluteBoundingBox.width,
    height: doc.absoluteBoundingBox.height,
    exportAsync: async () => ({ document: structuredClone(doc) }),
  };
}
const asSelection = (layer: object) => [layer as SceneNode];
function caption(characters: string, name = "Caption") {
  return {
    ...liveLayer({
      id: "1:2",
      name,
      type: "TEXT",
      characters,
      style,
      absoluteBoundingBox: box,
      fills: [solid],
    }),
    getStyledTextSegments: () => [
      { ...style, start: 0, end: characters.length, characters },
    ],
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("selection to generated code", () => {
  it("keeps Twig design copy literal and preserves boolean component properties", async () => {
    const text = caption("Show {{ count }}");
    const { document: textDoc } = await text.exportAsync();
    const slotDoc = {
      id: "slot",
      name: "TwigContent",
      type: "FRAME",
      absoluteBoundingBox: box,
      children: [textDoc],
    };
    const slot = { ...liveLayer(slotDoc), children: [text] };
    const instance = {
      id: "card",
      name: "Cards:Notice",
      type: "INSTANCE",
      absoluteBoundingBox: box,
      children: [slotDoc],
      componentProperties: { dismissible: { type: "BOOLEAN", value: false } },
    };
    const twig = {
      ...settings,
      framework: "Tailwind",
      tailwindGenerationMode: "twig",
    } as const;
    const component = await nodesToJSON(
      asSelection({ ...liveLayer(instance), children: [slot] }),
      twig,
    );
    const code = await convertToCode(component, twig);
    expect(code).toContain('<twig:Cards:Notice :dismissible="false">');
    expect(code).toContain("Show &#123;{ count }}");
    const empty = await nodesToJSON(
      asSelection(liveLayer({ ...instance, children: [] })),
      twig,
    );
    expect(await convertToCode(empty, twig)).toContain(
      '<twig:Cards:Notice :dismissible="false" />',
    );
    const ordinary = await nodesToJSON(
      asSelection({
        ...liveLayer({ ...instance, name: "Notice card" }),
        children: [slot],
      }),
      twig,
    );
    const fallback = await convertToCode(ordinary, twig);
    expect(fallback).toContain('data-dismissible="false"');
    expect(fallback).not.toContain("<twig:");
  });

  it("reports image errors only to the conversion that could not embed the fill", async () => {
    const image = liveLayer({
      id: "missing-image",
      name: "Missing photo",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      fills: [{ type: "IMAGE", imageRef: "photo", scaleMode: "FILL" }],
    });
    vi.stubGlobal("figma", {
      getNodeByIdAsync: async () => null,
      mixed: Symbol(),
    });
    const [photo, text] = await Promise.all([
      nodesToJSON(asSelection(image), settings),
      nodesToJSON(asSelection(caption("A caption")), settings),
    ]);
    const [failed, captionResult] = await Promise.all([
      renderSelection(photo, { ...settings, embedImages: true }),
      renderSelection(text, { ...settings, embedImages: true }),
    ]);
    expect(failed.diagnostics).toEqual([
      "Missing photo: Could not embed the image fill. A placeholder is shown.",
    ]);
    expect(captionResult.diagnostics).toEqual([]);
  });

  it("serializes styled SVGs as React props in every JSX export", async () => {
    const icon = liveLayer({
      id: "icon",
      name: "Icon",
      type: "VECTOR",
      absoluteBoundingBox: box,
    });
    const nodes = await nodesToJSON(asSelection(icon), settings);
    nodes[0].svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path fill-rule="evenodd" style="opacity: 0.5" d="M0 0h20v20z"/></svg>';
    nodes[0].canBeFlattened = true;
    const options = { ...settings, embedVectors: true };
    for (const output of [
      { framework: "HTML", htmlGenerationMode: "jsx" },
      { framework: "HTML", htmlGenerationMode: "styled-components" },
      { framework: "Tailwind", tailwindGenerationMode: "jsx" },
    ] as const) {
      expect(await convertToCode(nodes, { ...options, ...output })).toContain(
        'fillRule={"evenodd"} style={{"opacity":"0.5"}}',
      );
    }
    expect(await convertToCode(nodes, options)).toContain(
      'fill-rule="evenodd" style="opacity: 0.5"',
    );
  });

  it("exports editable ring geometry across frameworks", async () => {
    const ring = liveLayer({
      id: "ring",
      name: "Ring",
      type: "ELLIPSE",
      absoluteBoundingBox: box,
      fills: [solid],
      arcData: { startingAngle: 0, endingAngle: 2 * Math.PI, innerRadius: 0.6 },
    });
    const nodes = await nodesToJSON(asSelection(ring), settings);
    for (const [framework, path] of [
      ["HTML", 'd="M1 0.5 C'],
      ["Tailwind", 'd="M1 0.5 C'],
      ["Compose", "cubicTo("],
      ["Flutter", "..cubicTo("],
      ["SwiftUI", "path.addCurve("],
    ] as const) {
      const result = await renderSelection(nodes, { ...settings, framework });
      expect(result.code).toContain(path);
      expect(result.diagnostics).toEqual([]);
    }
  });

  it("preserves measured boolean holes, rounded corners, and vector stroke settings", async () => {
    const hole = {
      windingRule: "EVENODD",
      data: "M 0 0 L 120 0 L 120 40 L 0 40 Z M 30 10 L 90 10 L 90 30 L 30 30 Z",
    };
    const boolean = liveLayer({
      id: "boolean",
      name: "Cutout",
      type: "BOOLEAN_OPERATION",
      absoluteBoundingBox: box,
      fills: [solid],
      strokes: [solid],
      strokeAlign: "CENTER",
      strokeWeight: 4,
      strokeJoin: "BEVEL",
      fillGeometry: [hole],
    });
    const rounded = liveLayer({
      id: "round",
      name: "Rounded",
      type: "POLYGON",
      pointCount: 3,
      cornerRadius: 4,
      absoluteBoundingBox: box,
      fills: [solid],
      fillGeometry: [
        { windingRule: "NONZERO", data: "M 0 40 Q 60 0 120 40 Z" },
      ],
    });
    const open = liveLayer({
      id: "open",
      name: "Wire",
      type: "VECTOR",
      absoluteBoundingBox: box,
      strokes: [solid],
      strokeWeight: 3,
      strokeCap: "ROUND",
      strokeJoin: "MITER",
      strokeMiterLimit: 6,
      vectorPaths: [{ windingRule: "NONE", data: "M 0 0 L 80 20 L 120 40" }],
    });
    const nodes = await nodesToJSON(
      [boolean, rounded, open] as unknown as SceneNode[],
      settings,
    );
    for (const [framework, tokens] of [
      [
        "HTML",
        [
          'fill-rule="evenodd"',
          "Q0.5 0 1 1",
          'stroke-linejoin="bevel"',
          'stroke-linecap="round"',
          'stroke-miterlimit="6"',
        ],
      ],
      [
        "Tailwind",
        ['fillRule="evenodd"', "Q0.5 0 1 1", 'strokeLinejoin="bevel"'],
      ],
      [
        "Compose",
        [
          "PathFillType.EvenOdd",
          "quadraticTo(",
          "StrokeJoin.Bevel",
          "StrokeCap.Round",
          "miter = 6f",
        ],
      ],
      [
        "Flutter",
        [
          "PathFillType.evenOdd",
          "quadraticBezierTo(",
          "StrokeJoin.bevel",
          "StrokeCap.round",
          "miterLimit: 6",
        ],
      ],
      [
        "SwiftUI",
        [
          "FillStyle(eoFill: true)",
          "addQuadCurve(",
          "lineJoin: .bevel",
          "lineCap: .round",
          "miterLimit: 6",
        ],
      ],
    ] as const) {
      const result = await renderSelection(nodes, { ...settings, framework });
      for (const token of tokens) expect(result.code).toContain(token);
      expect(result.diagnostics).toEqual([]);
    }
  });

  it.each([
    { width: 0, height: 40, axis: "width" },
    { width: 120, height: 0, axis: "height" },
  ])(
    "keeps stroked vectors visible with zero $axis",
    async ({ width, height, axis }) => {
      const vector = liveLayer({
        id: "wire",
        name: "Wire",
        type: "VECTOR",
        absoluteBoundingBox: { ...box, width, height },
        strokes: [solid],
        strokeWeight: 4,
        strokeCap: "ROUND",
        vectorPaths: [
          { windingRule: "NONE", data: `M 0 0 L ${width} ${height}` },
        ],
      });
      const editable = { ...settings, embedVectors: false };
      const nodes = await nodesToJSON(asSelection(vector), editable);
      for (const framework of ["HTML", "Tailwind"] as const) {
        const code = await convertToCode(nodes, { ...editable, framework });
        expect(code).toMatch(new RegExp(`<svg [^>]*${axis}: "?1px`));
      }
      const preview = await generateHTMLPreview(nodes, editable);
      expect(preview.viewport).toEqual({
        width: width + 4,
        height: height + 4,
      });
    },
  );

  it("reports unsupported endings and preserves editable dash patterns", async () => {
    const vector = liveLayer({
      id: "wire",
      name: "Wire",
      type: "VECTOR",
      absoluteBoundingBox: box,
      strokes: [solid],
      strokeWeight: 4,
      strokeCap: "ARROW_LINES",
      dashPattern: [6, 4],
      vectorPaths: [{ windingRule: "NONE", data: "M 0 0 L 120 40" }],
    });
    const editable = { ...settings, embedVectors: false };
    const nodes = await nodesToJSON(asSelection(vector), editable);
    const html = await renderSelection(nodes, {
      ...editable,
      framework: "HTML",
    });
    expect(html.diagnostics).toEqual(["Wire: HTML omits this line ending."]);
    expect(html.code).toContain('stroke-dasharray="6 4"');
    const flutter = await renderSelection(nodes, {
      ...editable,
      framework: "Flutter",
    });
    expect(flutter.code).toContain("dashes: [6, 4]");
    expect(flutter.diagnostics).toEqual([
      "Wire: Flutter omits this line ending.",
    ]);
  });

  it.each(["INSIDE", "OUTSIDE"] as const)(
    "preserves %s web strokes on editable outlines with holes",
    async (strokeAlign) => {
      const vector = liveLayer({
        id: "ring",
        name: "Ring",
        type: "VECTOR",
        absoluteBoundingBox: box,
        strokes: [solid],
        strokeWeight: 4,
        strokeAlign,
        vectorPaths: [
          {
            windingRule: "EVENODD",
            data: "M 0 0 L 120 0 L 120 40 L 0 40 Z M 30 10 L 90 10 L 90 30 L 30 30 Z",
          },
        ],
      });
      const editable = { ...settings, embedVectors: false };
      const nodes = await nodesToJSON(asSelection(vector), editable);
      for (const framework of ["HTML", "Tailwind"] as const) {
        const result = await renderSelection(nodes, { ...editable, framework });
        expect(result.code).toMatch(/stroke(?:-w|W)idth="8"/);
        expect(result.code).toMatch(
          strokeAlign === "INSIDE"
            ? /clip(?:-p|P)ath:.*path\(evenodd, .*view-box/
            : /<mask id="figma-stroke-.*maskUnits="userSpaceOnUse".*fill(?:-r|R)ule="evenodd" fill="black".*mask="url\(#figma-stroke-/,
        );
        expect(result.diagnostics).toEqual([]);
      }
    },
  );

  it("applies a drop shadow to the editable web outline instead of its box", async () => {
    const triangle = liveLayer({
      id: "triangle",
      name: "Triangle",
      type: "POLYGON",
      pointCount: 3,
      absoluteBoundingBox: box,
      fills: [solid],
      effects: [
        {
          type: "DROP_SHADOW",
          offset: { x: 2, y: 3 },
          radius: 6,
          color: { r: 0, g: 0, b: 0, a: 0.5 },
        },
      ],
    });
    const nodes = await nodesToJSON(asSelection(triangle), settings);
    for (const framework of ["HTML", "Tailwind"] as const) {
      const code = await convertToCode(nodes, { ...settings, framework });
      expect(code).toMatch(/<svg [^>]*filter: "?drop-shadow\(2px 3px 3px rgba/);
      expect(code).not.toContain("box-shadow");
    }
  });

  it("exports a stroke-only vector without closing or filling its path", async () => {
    const vector = liveLayer({
      id: "curve",
      name: "Curve",
      type: "VECTOR",
      absoluteBoundingBox: box,
      strokes: [solid],
      strokeWeight: 4,
      strokeAlign: "CENTER",
      vectorPaths: [{ windingRule: "NONE", data: "M 0 20 Q 60 0 120 20" }],
    });
    const nodes = await nodesToJSON(asSelection(vector), settings);
    const html = await convertToCode(nodes, settings);
    expect(html).toContain('d="M0 0.5 Q0.5 0 1 0.5" fill="none"');
    const compose = await convertToCode(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(compose).toContain("quadraticTo(size.width * 0.5f");
    expect(compose).not.toContain("close()");
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(swift).toContain("path.addQuadCurve");
    expect(swift).not.toContain("path.closeSubpath()");
  });

  it("exports a rounded Compose border outside the shape without changing layout", async () => {
    const node = liveLayer({
      id: "outline",
      name: "Outline",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      cornerRadius: 8,
      strokes: [solid],
      strokeWeight: 4,
      strokeAlign: "OUTSIDE",
    });
    const nodes = await nodesToJSON(asSelection(node), settings);
    const compose = await renderSelection(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(compose.code).toContain("RoundedCornerShape(8.dp).createOutline");
    expect(compose.code).toContain("ClipOp.Difference");
    expect(compose.code).toContain("Stroke(width = 8.dp.toPx()");
    expect(compose.diagnostics).toEqual([]);
  });

  it("exports resize-sensitive freeform children in Compose and SwiftUI", async () => {
    const document = {
      id: "child",
      name: "Resized child",
      type: "RECTANGLE",
      fills: [solid],
      absoluteBoundingBox: {
        x: box.x + 10,
        y: box.y + 10,
        width: 60,
        height: 20,
      },
      constraints: { horizontal: "STRETCH", vertical: "SCALE" },
    };
    const frame = liveLayer({
      id: "panel",
      name: "Panel",
      type: "FRAME",
      layoutMode: "NONE",
      absoluteBoundingBox: box,
      children: [document],
    });
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: [liveLayer(document)] }),
      settings,
    );
    const compose = await renderSelection(nodes, {
      ...settings,
      framework: "Compose",
    });
    const swift = await renderSelection(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(compose.code).toContain("Modifier.matchParentSize()");
    expect(compose.code).toContain("constraints.maxWidth * 1f + -60.dp.toPx()");
    expect(compose.code).toContain("constraints.maxHeight * 0.5f");
    expect(swift.code).toContain("FigmaFreeformLayout(designSize:");
    expect(swift.code).toContain("size: .init(fraction: 1, offset: -60)");
    expect(swift.code).toContain("size: .init(fraction: 0.5, offset: 0)");
    expect(swift.code).not.toContain(".offset(");
    expect(swift.diagnostics).toEqual([]);
    expect(compose.diagnostics).toEqual([]);
  });

  it("isolates inline SVG definitions and preserves color variables in XML and JSX", async () => {
    const nodes = await nodesToJSON(
      ["1:2", "3:4"].flatMap((id) =>
        asSelection(
          liveLayer({
            id,
            name: `Icon ${id}`,
            type: "VECTOR",
            absoluteBoundingBox: box,
          }),
        ),
      ),
      settings,
    );
    for (const node of nodes) {
      node.canBeFlattened = true;
      node.svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><defs><linearGradient id="paint0"><stop stop-color="#ff0000" /></linearGradient></defs><path id="part" fill="url(#paint0)" style="fill: #ff0000; stroke: #00ff00" d="M0 0h20v20z"/><use href="#part" /></svg>';
      node.colorVariableMappings = new Map([
        ["#ff0000", { variableName: "accent", variableId: "red" }],
        ["#00ff00", { variableName: "trim", variableId: "green" }],
      ]);
    }
    for (const mode of ["html", "jsx"] as const) {
      const code = await convertToCode(nodes, {
        ...settings,
        embedVectors: true,
        htmlGenerationMode: mode,
      });
      const ids = [...code.matchAll(/\bid=(?:\{)?"([^"]+)"/g)].map(
        (match) => match[1],
      );
      expect(new Set(ids).size).toBe(4);
      expect(code).not.toContain('"paint0"');
      expect(code).not.toContain('"#part"');
      for (const id of ids.filter((id) => id.endsWith("paint0")))
        expect(code).toContain(`url(#${id})`);
      expect(code.match(/var\(--accent, #ff0000\)/g)).toHaveLength(4);
      expect(code.match(/var\(--trim, #00ff00\)/g)).toHaveLength(2);
    }
  });

  it("limits native ellipsis to the lines that fit a fixed text box", async () => {
    const label = caption("First\nSecond\nThird");
    const { document } = await label.exportAsync();
    const nodes = await nodesToJSON(
      asSelection({
        ...label,
        exportAsync: async () => ({
          document: {
            ...document,
            style: { ...style, textTruncation: "ENDING", maxLines: null },
          },
        }),
        getStyledTextSegments: () => [
          {
            ...label.getStyledTextSegments()[0],
            lineHeight: { unit: "PIXELS", value: 19 },
          },
        ],
      }),
      settings,
    );
    for (const [framework, limit] of [
      ["Flutter", "maxLines: 2"],
      ["Compose", "maxLines = 2"],
      ["SwiftUI", ".lineLimit(2)"],
    ] as const) {
      expect(await convertToCode(nodes, { ...settings, framework })).toContain(
        limit,
      );
    }
  });

  it("only emits internal links to layers with generated web elements", async () => {
    const label = caption("Jump to star");
    const target = liveLayer({
      id: "unsupported",
      name: "Star",
      type: "STAR",
      absoluteBoundingBox: box,
    });
    const labeled = {
      ...label,
      getStyledTextSegments: () => [
        {
          ...label.getStyledTextSegments()[0],
          hyperlink: { type: "NODE", value: target.id },
        },
      ],
    };
    const nodes = await nodesToJSON(
      [...asSelection(labeled), ...asSelection(target)],
      settings,
    );
    for (const framework of ["HTML", "Tailwind"] as const) {
      const result = await renderSelection(nodes, { ...settings, framework });
      expect(result.code).not.toContain("#figma-layer-unsupported");
      expect(result.diagnostics).toContain(
        "Caption: Some design links may need to be wired up in the exported view.",
      );
    }
  });

  it("keeps original swatches that round to the same Tailwind token", async () => {
    const node = liveLayer({
      id: "colors",
      name: "Colors",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      fills: [255, 254].map((r) => ({
        ...solid,
        color: { r: r / 255, g: 0, b: 0 },
      })),
    });
    const nodes = await nodesToJSON(asSelection(node), settings);
    const colors = collectLayerSolidColors(nodes, {
      ...settings,
      framework: "Tailwind",
      roundTailwindColors: true,
    });
    expect(colors.map(({ hex }) => hex)).toEqual(["FE0000", "FF0000"]);
    expect(new Set(colors.map(({ exportValue }) => exportValue)).size).toBe(1);
  });

  it("exports a SwiftUI linear-gradient stroke with both stops", async () => {
    const layer = liveLayer({
      id: "stroke",
      name: "Outline",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      strokeWeight: 3,
      strokeAlign: "INSIDE",
      strokes: [
        {
          type: "GRADIENT_LINEAR",
          opacity: 0.5,
          gradientHandlePositions: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 },
          ],
          gradientStops: [
            { position: 0, color: { r: 1, g: 0, b: 0, a: 0.5 } },
            { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } },
          ],
        },
      ],
    });
    const code = await convertToCode(
      await nodesToJSON(asSelection(layer), settings),
      { ...settings, framework: "SwiftUI" },
    );
    expect(code).toContain(".stroke(\n");
    expect(code).toContain("LinearGradient(stops:");
    expect(code).toContain(".opacity(0.25), location: 0");
    expect(code).toContain(".opacity(0.50), location: 1");
  });

  it("exports title case across runs, links, and box-height truncation", async () => {
    const label = caption("hELLO wORLD");
    const { document } = await label.exportAsync();
    const headlineStyle = {
      ...style,
      textCase: "TITLE",
      lineHeight: { unit: "PIXELS", value: 20 },
      hyperlink: { type: "URL", value: "https://example.org/?a=1&b=2" },
    };
    const nodes = await nodesToJSON(
      asSelection({
        ...label,
        exportAsync: async () => ({
          document: {
            ...document,
            style: { ...style, textTruncation: "ENDING", maxLines: null },
          },
        }),
        getStyledTextSegments: () => [
          { ...headlineStyle, start: 0, end: 2, characters: "hE" },
          {
            ...headlineStyle,
            start: 2,
            end: 11,
            characters: "LLO wORLD",
            fontWeight: 700,
          },
        ],
      }),
      settings,
    );
    const html = await convertToCode(nodes, settings);
    expect(html).toContain("-webkit-line-clamp: 2");
    expect(html.match(/<a href=/g)).toHaveLength(1);
    expect(html).toContain('href="https://example.org/?a=1&amp;b=2"');
    expect(html).toMatch(/>He<\/span>[\s\S]*>llo World<\/span>/);
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(swift).toContain(
      'caption.link = URL(string: "https://example.org/?a=1&b=2")',
    );
    const compose = await convertToCode(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(compose).toContain(
      'withLink(LinkAnnotation.Url("https://example.org/?a=1&b=2"))',
    );
    const flutter = await convertToCode(nodes, {
      ...settings,
      framework: "Flutter",
    });
    expect(flutter).toContain('recognizer("https://example.org/?a=1&b=2")');
    expect(flutter).toContain("package:url_launcher/url_launcher.dart");
  });

  it("applies shape masks and absolute resize constraints in web exports", async () => {
    const layer = {
      id: "mask",
      name: "Mask",
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, width: 20 },
      isMask: true,
      fills: [solid],
    };
    const masked = {
      ...layer,
      id: "content",
      name: "Content",
      isMask: false,
      absoluteBoundingBox: { ...box, width: 60, x: box.x + 10 },
      constraints: { horizontal: "STRETCH", vertical: "MIN" },
    };
    const frame = liveLayer({
      id: "frame",
      name: "Frame",
      type: "FRAME",
      layoutMode: "NONE",
      absoluteBoundingBox: box,
      children: [layer, masked],
    });
    const nodes = await nodesToJSON(
      asSelection({
        ...frame,
        children: [liveLayer(layer), liveLayer(masked)],
      }),
      settings,
    );
    const html = await convertToCode(nodes, {
      ...settings,
      showLayerNames: true,
    });
    expect(html).toContain("clip-path: inset(0px calc(100% - 20px)");
    expect(html).toMatch(
      /data-layer="Content"[^>]*width: auto[^>]*left: 10px; top: 0px; right: 50px/,
    );
    expect(html).not.toContain('data-layer="Mask"');
    const tailwind = await convertToCode(nodes, {
      ...settings,
      framework: "Tailwind",
    });
    expect(tailwind).toContain("clipPath: ");
    expect(tailwind).toContain("w-auto");
    expect(tailwind).toContain("right-[50px]");
  });

  it("clips rotated rectangles and vector holes in the parent's web coordinates", async () => {
    const rectangle = {
      id: "mask",
      name: "Rotated mask",
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, width: 40, height: 20 },
      isMask: true,
      fills: [solid],
    };
    const vector = {
      id: "mask",
      name: "Cutout mask",
      type: "VECTOR",
      absoluteBoundingBox: box,
      isMask: true,
      fills: [solid],
      vectorPaths: [
        {
          windingRule: "EVENODD",
          data: "M 0 0 L 120 0 L 120 40 L 0 40 Z M 30 10 L 90 10 L 90 30 L 30 30 Z",
        },
      ],
    };
    const tile = {
      id: "tile",
      name: "Masked tile",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      fills: [solid],
    };
    const fixtures = [
      {
        layer: {
          ...liveLayer(rectangle),
          absoluteTransform: [
            [0, -1, box.x + 60],
            [1, 0, box.y],
          ],
        },
        path: "M60 0 L60 40 L40 40 L40 0 Z",
      },
      {
        layer: liveLayer(vector),
        path: "M0 0 L120 0 L120 40 L0 40 Z M30 10 L90 10 L90 30 L30 30 Z",
      },
    ];
    const web = { ...settings, embedVectors: false, showLayerNames: true };
    for (const { layer, path } of fixtures) {
      const parent = liveLayer({
        id: "parent",
        name: "Parent",
        type: "FRAME",
        layoutMode: "NONE",
        absoluteBoundingBox: box,
        children: [layer.type === "VECTOR" ? vector : rectangle, tile],
      });
      const nodes = await nodesToJSON(
        asSelection({ ...parent, children: [layer, liveLayer(tile)] }),
        web,
      );
      for (const framework of ["HTML", "Tailwind"] as const) {
        const result = await renderSelection(nodes, { ...web, framework });
        expect(result.code).toContain(path);
        expect(result.code).toContain('data-layer="Masked tile"');
        expect(result.code).not.toContain(`data-layer="${layer.name}"`);
        expect(result.diagnostics).toEqual([]);
        expect(result.code.includes("path(evenodd,")).toBe(
          layer.type === "VECTOR",
        );
      }
    }
  });

  it("reports the placeholder when an attempted SVG embed fails", async () => {
    const vector = liveLayer({
      id: "unavailable",
      name: "Unavailable vector",
      type: "VECTOR",
      absoluteBoundingBox: box,
      vectorPaths: [],
    });
    const embedded = { ...settings, embedVectors: true };
    const nodes = await nodesToJSON(asSelection(vector), embedded);
    nodes[0].canBeFlattened = true;
    vi.stubGlobal("figma", { getNodeByIdAsync: async () => null });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const framework of ["HTML", "Tailwind"] as const) {
        const result = await renderSelection(nodes, { ...embedded, framework });
        expect(result.code).toContain("<div");
        expect(result.diagnostics).toEqual([
          "Unavailable vector: Could not embed the SVG. This vector uses a placeholder.",
        ]);
      }
    } finally {
      log.mockRestore();
    }
  });

  it("normalizes REST constraint names before web and native placement", async () => {
    const layer = {
      id: "pinned",
      name: "Pinned",
      type: "RECTANGLE",
      absoluteBoundingBox: {
        ...box,
        x: box.x + 10,
        y: box.y + 5,
        width: 60,
        height: 20,
      },
      constraints: { horizontal: "LEFT_RIGHT", vertical: "BOTTOM" },
      fills: [solid],
    };
    const frame = liveLayer({
      id: "frame",
      name: "Parent",
      type: "FRAME",
      layoutMode: "NONE",
      absoluteBoundingBox: box,
      children: [layer],
    });
    const snapshot = liveLayer(layer);
    const { constraints: _restOnly, ...liveChild } = snapshot;
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: [liveChild] }),
      settings,
    );
    const root = nodes[0];
    expect("children" in root && root.children[0]).toMatchObject({
      constraints: { horizontal: "STRETCH", vertical: "MAX" },
    });
    const html = await convertToCode(nodes, { ...settings, framework: "HTML" });
    expect(html).toContain("left: 10px");
    expect(html).toContain("right: 50px");
    expect(html).toContain("bottom: 15px");
  });

  it("uses the host size for centered and scaled Flutter absolute children", async () => {
    const rectangle = (mode: ConstraintType, x: number) => ({
      id: mode,
      name: mode,
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, x: box.x + x, width: 30 },
      constraints: { horizontal: mode, vertical: "MIN" },
      fills: [solid],
    });
    const children = [rectangle("CENTER", 45), rectangle("SCALE", 30)];
    const frame = liveLayer({
      id: "parent",
      name: "Parent",
      type: "FRAME",
      layoutMode: "NONE",
      absoluteBoundingBox: box,
      children,
    });
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: children.map(liveLayer) }),
      settings,
    );
    const flutter = await convertToCode(nodes, {
      ...settings,
      framework: "Flutter",
    });
    expect(flutter).toContain("left: bounds.maxWidth / 2 + (-15)");
    expect(flutter).toContain("left: bounds.maxWidth * 0.25");
    expect(flutter).toContain("right: bounds.maxWidth * 0.5");
  });

  it("gives a zero-height preview room for its painted stroke", async () => {
    const layer = liveLayer({
      id: "line",
      name: "Line",
      type: "LINE",
      absoluteBoundingBox: { ...box, height: 0 },
      strokes: [solid],
      strokeWeight: 6,
    });
    const preview = await generateHTMLPreview(
      await nodesToJSON(asSelection(layer), settings),
      settings,
    );
    expect(preview.size).toEqual({ width: 120, height: 0 });
    expect(preview.viewport).toEqual({ width: 120, height: 6 });
    expect(preview.content).toContain("top: 3px; width: 120px; height: 0px");
  });

  it("includes a remote grandchild's painted stroke even when the host omits render bounds", async () => {
    const doc = {
      id: "outer",
      name: "Outer",
      type: "FRAME",
      absoluteBoundingBox: box,
      children: [
        {
          id: "middle",
          name: "Middle",
          type: "FRAME",
          absoluteBoundingBox: box,
          children: [
            {
              id: "badge",
              name: "Badge",
              type: "RECTANGLE",
              absoluteBoundingBox: {
                x: box.x + 110,
                y: box.y,
                width: 20,
                height: 10,
              },
              strokes: [solid],
              strokeWeight: 4,
              strokeAlign: "OUTSIDE",
            },
          ],
        },
      ],
    };
    const middle = doc.children[0];
    const [badge] = middle.children;
    const live = {
      ...liveLayer(doc),
      children: [{ ...liveLayer(middle), children: [liveLayer(badge)] }],
    };
    const preview = await generateHTMLPreview(
      await nodesToJSON(asSelection(live), settings),
      settings,
    );
    expect(preview.viewport).toEqual({ width: 134, height: 44 });
    const clippedMiddle = { ...middle, clipsContent: true };
    const clipped = {
      ...liveLayer({ ...doc, children: [clippedMiddle] }),
      children: [{ ...liveLayer(clippedMiddle), children: [liveLayer(badge)] }],
    };
    const clippedPreview = await generateHTMLPreview(
      await nodesToJSON(asSelection(clipped), settings),
      settings,
    );
    expect(clippedPreview.viewport).toEqual({ width: 120, height: 40 });
  });

  it("builds valid blend modes aligned with the CSS background layers that are emitted", async () => {
    const layer = liveLayer({
      id: "paint",
      name: "Paint",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      fills: [
        solid,
        { type: "VIDEO", videoRef: "unavailable", blendMode: "SCREEN" },
        { ...solid, opacity: 0.5 },
        { ...solid, opacity: 0.5, blendMode: "HARD_LIGHT" },
      ],
    });
    const html = await convertToCode(
      await nodesToJSON(asSelection(layer), settings),
      settings,
    );
    expect(html.split("linear-gradient(")).toHaveLength(3);
    expect(html).toContain("background-blend-mode: hard-light, normal");
    expect(html).not.toContain("hard_light");
    expect(html).not.toContain("screen");
  });

  it("uses an adjustable background box for an absolute stretched image", async () => {
    const picture = {
      id: "photo",
      name: "Cover",
      type: "RECTANGLE",
      absoluteBoundingBox: {
        x: box.x + 10,
        y: box.y + 3,
        width: 80,
        height: 20,
      },
      constraints: { horizontal: "STRETCH", vertical: "STRETCH" },
      fills: [{ type: "IMAGE", imageRef: "cover", scaleMode: "FILL" }],
    };
    const frame = {
      id: "outer",
      name: "Outer",
      type: "FRAME",
      absoluteBoundingBox: box,
      children: [picture],
    };
    const nodes = await nodesToJSON(
      asSelection({ ...liveLayer(frame), children: [liveLayer(picture)] }),
      settings,
    );
    const html = await convertToCode(nodes, settings);
    expect(html).toContain("width: auto; height: auto");
    expect(html).toContain("right: 30px; bottom: 17px");
    expect(html).toContain("background-size: 100% 100%");
    expect(html).not.toContain("<img");
    const tailwind = await convertToCode(nodes, {
      ...settings,
      framework: "Tailwind",
    });
    expect(tailwind).toContain("bg-[length:100%_100%]");
    expect(tailwind).not.toContain("<img");

    const covered = await nodesToJSON(
      asSelection(
        liveLayer({
          ...picture,
          fills: [...picture.fills, solid],
        }),
      ),
      settings,
    );
    expect(await convertToCode(covered, settings)).not.toContain(
      "placehold.co",
    );
  });

  it("preserves punctuation, interpolation markers and markup as literal design text", async () => {
    vi.stubGlobal("figma", { mixed: Symbol() });
    const text = 'Don\'t press "Save" <b>yet</b> $price \\path\nNext';
    const nodes = await nodesToJSON(asSelection(caption(text)), settings);
    const html = await convertToCode(nodes, settings);
    expect(html).toContain("&lt;b&gt;yet&lt;/b&gt;");
    expect(html).toContain("<br/>Next");
    expect((await generateHTMLPreview(nodes, settings)).content).toContain(
      "&lt;b&gt;",
    );
    for (const tailwindGenerationMode of ["html", "jsx"] as const) {
      const code = await convertToCode(nodes, {
        ...settings,
        framework: "Tailwind",
        tailwindGenerationMode,
      });
      expect(code).toContain("&lt;b&gt;");
    }
    const flutter = await convertToCode(nodes, {
      ...settings,
      framework: "Flutter",
    });
    expect(flutter).toContain(JSON.stringify(text).replace(/\$/g, "\\$"));
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(swift).toContain("Text(verbatim: " + JSON.stringify(text) + ")");
  });

  it("keeps punctuation inside web font families and color declarations", async () => {
    vi.stubGlobal("figma", { mixed: Symbol() });
    const text = caption("Ticket");
    const family = "Studio`s; Alternate, Serif";
    const nodes = await nodesToJSON(
      asSelection({
        ...text,
        getStyledTextSegments: () =>
          text.getStyledTextSegments().map((run) => ({
            ...run,
            fontName: { family, style: "Regular" },
            fills: [{ ...solid, opacity: 0.5 }],
          })),
      }),
      settings,
    );
    for (const htmlGenerationMode of ["svelte", "styled-components"] as const) {
      const { code, textStyles } = await renderSelection(nodes, {
        ...settings,
        htmlGenerationMode,
      });
      const generatedFamily =
        htmlGenerationMode === "styled-components"
          ? family.replace("`", "\\`")
          : family;
      expect(code).toContain('font-family: "' + generatedFamily + '";');
      expect(code).toContain("color: rgba(0, 0, 0, 0.50);");
      expect(textStyles.split("\n")).toContain(
        'font-family: "' + family + '";',
      );
    }
    const { code, textStyles } = await renderSelection(nodes, {
      ...settings,
      htmlGenerationMode: "jsx",
    });
    expect(code).toContain(`fontFamily: ${JSON.stringify('"' + family + '"')}`);
    expect(textStyles.split("\n")).toContain('color: "rgba(0, 0, 0, 0.50)";');
  });

  it("keeps Fill sizing on auto-resizing text and absolute layers in web exports", async () => {
    vi.stubGlobal("figma", { mixed: Symbol() });
    const label = caption("Flexible");
    const { document: textDoc } = await label.exportAsync();
    const text = {
      ...textDoc,
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "FILL",
      style: { ...textDoc.style, textAutoResize: "WIDTH_AND_HEIGHT" },
    };
    const overlay = {
      type: "RECTANGLE",
      id: "overlay",
      name: "Overlay",
      fills: [solid],
      absoluteBoundingBox: { ...box, x: box.x + 5 },
      layoutPositioning: "ABSOLUTE",
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "FILL",
    };
    const parent = {
      type: "FRAME",
      id: "flow",
      name: "Flow",
      absoluteBoundingBox: box,
      layoutMode: "HORIZONTAL",
      children: [text, overlay],
    };
    const nodes = await nodesToJSON(
      asSelection({
        ...liveLayer(parent),
        children: [
          {
            ...liveLayer(text),
            getStyledTextSegments: label.getStyledTextSegments,
          },
          liveLayer(overlay),
        ],
      }),
      settings,
    );
    const html = await convertToCode(nodes, {
      ...settings,
      showLayerNames: true,
    });
    expect(html).toMatch(
      /data-layer="Caption"[^>]*flex: 1 1 0; align-self: stretch/,
    );
    expect(html).toMatch(
      /data-layer="Overlay"[^>]*width: 100%; height: 100%;[^>]*position: absolute/,
    );
    const tailwind = await convertToCode(nodes, {
      ...settings,
      framework: "Tailwind",
      showLayerNames: true,
      useTailwind4: false,
    });
    expect(tailwind).toMatch(/data-layer="Caption"[^>]*flex-1 self-stretch/);
    expect(tailwind).toMatch(
      /data-layer="Overlay"[^>]*w-full h-full[^>]*absolute/,
    );
  });

  it.each([true, false])(
    "prefixes Tailwind utilities across single- and multi-segment JSX with v4=%s",
    async (useTailwind4) => {
      vi.stubGlobal("figma", { mixed: Symbol() });
      const text = caption("Hello world", "Caption");
      const nodes = await nodesToJSON(
        asSelection({
          ...text,
          getStyledTextSegments: () => [
            { ...style, start: 0, end: 5, characters: "Hello" },
            {
              ...style,
              fontWeight: 700,
              start: 5,
              end: 11,
              characters: " world",
            },
          ],
        }),
        settings,
      );
      const code = await convertToCode(nodes, {
        ...settings,
        framework: "Tailwind",
        tailwindGenerationMode: "jsx",
        showLayerNames: true,
        useTailwind4,
        customTailwindPrefix: "tw-",
      });
      const prefix = useTailwind4 ? "tw:" : "tw-";
      expect(code).toContain('className="Caption ' + prefix);
      expect(code).toContain('<span className="' + prefix);
      expect(code).toContain(prefix + "font-bold");
      expect(code).not.toContain(' class="');
    },
  );

  it("keeps native dimensions for diagonal children and selected roots", async () => {
    const side = 120 / Math.SQRT2;
    const doc = {
      id: "1:3",
      type: "RECTANGLE",
      name: "Diagonal",
      rotation: Math.PI / 4,
      absoluteBoundingBox: { x: 30, y: 40, width: side, height: side },
    };
    const c = Math.SQRT1_2;
    const child = {
      ...liveLayer(doc),
      width: 100,
      height: 20,
      absoluteTransform: [
        [c, -c, 30 + 20 * c],
        [c, c, 40],
      ],
    };
    const frame = {
      ...liveLayer({
        id: "1:1",
        name: "Frame",
        type: "FRAME",
        absoluteBoundingBox: box,
        children: [doc],
      }),
      children: [child],
    };
    const [root] = await nodesToJSON(asSelection(frame), settings);
    expect(root).toMatchObject({ children: [{ width: 100, height: 20 }] });
    expect(await nodesToJSON(asSelection(child), settings)).toMatchObject([
      { width: 100, height: 20 },
    ]);
  });

  it("keeps overlapping group children together and composites their opacity", async () => {
    vi.stubGlobal("figma", { mixed: Symbol() });
    const front = {
      id: "3:3",
      name: "Front",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      fills: [solid],
    };
    const back = { ...front, id: "3:4", name: "Back" };
    const group = {
      id: "3:2",
      name: "Badge",
      type: "GROUP",
      opacity: 0.5,
      absoluteBoundingBox: box,
      children: [front, back],
    };
    const frame = {
      id: "3:1",
      name: "Row",
      type: "FRAME",
      layoutMode: "HORIZONTAL",
      absoluteBoundingBox: box,
      children: [group],
    };
    // The canvas axes are rotated by 90 degrees. A 4px, 7px offset from
    // the group origin appears on canvas as (-7, 4).
    const canvasPose = (x: number, y: number) => [
      [0, -1, x],
      [1, 0, y],
    ];
    const nodes = await nodesToJSON(
      asSelection({
        ...liveLayer(frame),
        absoluteTransform: canvasPose(0, 0),
        children: [
          {
            ...liveLayer(group),
            absoluteTransform: canvasPose(-20, 10),
            children: [front, back].map((doc) => ({
              ...liveLayer(doc),
              absoluteTransform: canvasPose(-27, 14),
            })),
          },
        ],
      }),
      settings,
    );
    expect(nodes).toMatchObject([
      {
        children: [
          {
            type: "GROUP",
            opacity: 0.5,
            x: 10,
            y: 20,
            children: [
              { x: 4, y: 7 },
              { x: 4, y: 7 },
            ],
          },
        ],
      },
    ]);
    const html = await convertToCode(nodes, settings);
    expect(html).toContain("opacity: 0.50");
    expect(html.match(/left: 4px; top: 7px; position: absolute/g)).toHaveLength(
      2,
    );
    const tailwind = await convertToCode(nodes, {
      ...settings,
      framework: "Tailwind",
    });
    expect(tailwind).toContain("opacity-50");
    expect(tailwind.match(/left-\[4px\] top-\[7px\] absolute/g)).toHaveLength(
      2,
    );
    for (const [framework, opacity] of [
      ["Flutter", "opacity: 0.50"],
      ["SwiftUI", ".opacity(0.50)"],
      ["Compose", "graphicsLayer(alpha = 0.50f"],
    ] as const) {
      expect(await convertToCode(nodes, { ...settings, framework })).toContain(
        opacity,
      );
    }
  });

  it("keeps styles, names and preview dimensions local to each HTML conversion", async () => {
    vi.stubGlobal("figma", { mixed: Symbol() });
    const a = await nodesToJSON(
      asSelection(caption("Alpha", "First")),
      settings,
    );
    const b = await nodesToJSON(
      asSelection(caption("Beta", "Second")),
      settings,
    );
    const svelte = { ...settings, htmlGenerationMode: "svelte" as const };
    const [one, two] = await Promise.all([
      htmlMain(a, svelte),
      htmlMain(b, svelte, true),
    ]);
    expect(one.html).toContain(".first_span");
    expect(one.html).not.toContain(".second_span");
    expect(two.textStyles).toContain("Beta");
    expect(two.textStyles).not.toContain("Alpha");
  });

  function rasterHost(exportAsync: () => Promise<Uint8Array>) {
    const image = {
      x: 0,
      y: 0,
      removed: false,
      resizeWithoutConstraints:
        vi.fn<(width: number, height: number) => void>(),
      setFillsAsync: vi.fn<(fills: readonly Paint[]) => Promise<void>>(
        async () => {},
      ),
      remove: vi.fn<() => void>(() => {
        image.removed = true;
      }),
      exportAsync,
    };
    return {
      image,
      figma: {
        mixed: Symbol(),
        viewport: { bounds: box },
        createRectangle: () => image,
      },
    };
  }

  it("uses bounded image thumbnails in the design reference without changing copied placeholders", async () => {
    const photo = liveLayer({
      id: "photo",
      name: "Photo",
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, width: 1280, height: 960 },
      fills: [{ type: "IMAGE", imageHash: "photo", scaleMode: "FILL" }],
    });
    const exportAsync = vi.fn<() => Promise<Uint8Array>>(async () =>
      Uint8Array.of(1, 2, 3),
    );
    const host = rasterHost(exportAsync);
    vi.stubGlobal("figma", {
      ...host.figma,
      getNodeByIdAsync: async () => photo,
      base64Encode: (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)),
    });
    const nodes = await nodesToJSON(asSelection(photo), settings);
    const preview = await generateHTMLPreview(
      nodes,
      { ...settings, framework: "SwiftUI", embedImages: false },
      undefined,
      createPreviewImageLoader(() => true),
    );
    expect(preview.content).toContain("data:image/png;base64,AQID");
    expect(preview.size).toEqual({ width: 1280, height: 960 });
    expect(exportAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        constraint: { type: "SCALE", value: 0.5 },
      }),
    );
    expect(host.image.remove).toHaveBeenCalledOnce();
    expect(
      await convertToCode(nodes, {
        ...settings,
        framework: "HTML",
        embedImages: false,
      }),
    ).toContain("https://placehold.co/1280x960");
  });

  it("wraps a photo and a vector in a single JSX fragment", async () => {
    const photo = liveLayer({
      id: "photo",
      name: "Photo",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      fills: [{ type: "IMAGE", imageRef: "photo", scaleMode: "FILL" }],
    });
    const vector = liveLayer({
      id: "vector",
      name: "Vector",
      type: "VECTOR",
      absoluteBoundingBox: box,
      fills: [solid],
      vectorPaths: [
        { windingRule: "NONZERO", data: "M 0 0 L 120 0 L 60 40 Z" },
      ],
    });
    const nodes = await nodesToJSON(
      [...asSelection(photo), ...asSelection(vector)],
      settings,
    );
    for (const framework of ["HTML", "Tailwind"] as const) {
      const jsx = await convertToCode(nodes, {
        ...settings,
        framework,
        embedVectors: false,
        embedImages: false,
        htmlGenerationMode: "jsx",
        tailwindGenerationMode: "jsx",
      });
      expect(jsx).toMatch(/^<>\n[\s\S]*<img[\s\S]*<svg[\s\S]*\n<\/>$/);
    }
  });

  it("rasterizes only the fill on a scratch layer without changing the frame's children", async () => {
    const leaf = {
      id: "2:2",
      name: "Foreground",
      type: "RECTANGLE",
      visible: true,
      absoluteBoundingBox: box,
    };
    const paint = {
      type: "IMAGE",
      imageHash: "photo",
      scaleMode: "CROP",
      imageTransform: [
        [0.8, 0, 0.1],
        [0, 0.8, 0.1],
      ],
    };
    const doc = {
      id: "2:1",
      name: "Photo",
      type: "FRAME",
      absoluteBoundingBox: box,
      children: [leaf],
      fills: [paint],
    };
    const child = liveLayer(leaf);
    const frame = { ...liveLayer(doc), children: [child] };
    const exportAsync = vi.fn<() => Promise<Uint8Array>>(async () => {
      expect(child.visible).toBe(true);
      return Uint8Array.of(1, 2, 3);
    });
    const host = rasterHost(exportAsync);
    vi.stubGlobal("figma", {
      ...host.figma,
      getNodeByIdAsync: async () => frame,
      base64Encode: (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)),
    });
    const nodes = await nodesToJSON(asSelection(frame), settings);
    const html = await convertToCode(nodes, { ...settings, embedImages: true });
    expect(html).toContain("data:image/png;base64,AQID");
    expect(html).toContain("background-size: 100% 100%");
    expect(host.image.setFillsAsync).toHaveBeenCalledWith([paint]);
    expect(host.image.resizeWithoutConstraints).toHaveBeenCalledWith(120, 40);
    expect(exportAsync).toHaveBeenCalledOnce();
    expect(host.image.remove).toHaveBeenCalledOnce();
    expect(child.visible).toBe(true);
  });

  it("removes scratch image layers synchronously when an unfinished export is closed", async () => {
    const { promise, resolve } = Promise.withResolvers<Uint8Array>();
    const host = rasterHost(() => promise);
    const node = liveLayer({
      id: "frame",
      name: "Photo",
      type: "FRAME",
      absoluteBoundingBox: box,
      fills: [{ type: "IMAGE" }],
    });
    vi.stubGlobal("figma", host.figma);
    const exporting = exportImageFillAsPNG(asSelection(node)[0]);
    expect(host.image.removed).toBe(false);
    removeScratchImages();
    expect(host.image.removed).toBe(true);
    resolve(new Uint8Array());
    await exporting;
    expect(host.image.remove).toHaveBeenCalledOnce();
  });

  it("removes the scratch image layer after a rejected PNG export", async () => {
    const host = rasterHost(async () => {
      throw new Error("export failed");
    });
    const node = liveLayer({
      id: "frame",
      name: "Photo",
      type: "FRAME",
      absoluteBoundingBox: box,
      fills: [{ type: "IMAGE" }],
    });
    vi.stubGlobal("figma", host.figma);
    await expect(exportImageFillAsPNG(asSelection(node)[0])).rejects.toThrow(
      "export failed",
    );
    expect(host.image.remove).toHaveBeenCalledOnce();
  });
});

it("exports a selected fill-sized layer at its measured dimensions", async () => {
  const root = liveLayer({
    id: "5:1",
    type: "RECTANGLE",
    name: "Fill child",
    absoluteBoundingBox: box,
    layoutSizingHorizontal: "FILL",
    layoutSizingVertical: "FILL",
    fills: [solid],
  });
  const nodes = await nodesToJSON(asSelection(root), settings);
  const html = await convertToCode(nodes, settings);
  expect(html).toContain("width: 120px; height: 40px");
  const tw = await convertToCode(nodes, {
    ...settings,
    framework: "Tailwind",
    roundTailwindValues: false,
  });
  expect(tw).not.toMatch(/size-lf-stretch|self-stretch|size-"/);
  expect(tw).toMatch(/w-\S+ h-/);
});

it("chooses styled image elements from visible fills and preserves container children", async () => {
  const picture = { type: "IMAGE", imageRef: "photo", scaleMode: "FILL" };
  const doc = {
    id: "5:2",
    type: "RECTANGLE",
    name: "Cover",
    absoluteBoundingBox: box,
    fills: [picture],
  };
  const frame = {
    id: "5:3",
    type: "FRAME",
    name: "Image gallery",
    absoluteBoundingBox: box,
    children: [doc],
  };
  const nodes = await nodesToJSON(
    asSelection({ ...liveLayer(frame), children: [liveLayer(doc)] }),
    settings,
  );
  const styled = await convertToCode(nodes, {
    ...settings,
    htmlGenerationMode: "styled-components",
  });
  expect(styled).toMatch(/const StyledCover = styled\.img/);
  expect(styled).toMatch(/const StyledImagegallery = styled\.div/i);
  const invisible = await nodesToJSON(
    asSelection(
      liveLayer({ ...doc, fills: [{ ...picture, visible: false }, solid] }),
    ),
    settings,
  );
  expect(await convertToCode(invisible, settings)).not.toContain("<img");
});

it("preserves grid tracks, cell spans, gaps and placement in web and native output", async () => {
  const tile = {
    id: "6:2",
    type: "RECTANGLE",
    name: "Tile",
    absoluteBoundingBox: { x: 40, y: 55, width: 30, height: 20 },
    fills: [solid],
    layoutSizingHorizontal: "FILL",
  };
  const frame = {
    id: "6:1",
    type: "FRAME",
    name: "Grid",
    layoutMode: "GRID",
    absoluteBoundingBox: box,
    children: [tile],
  };
  const root = {
    ...liveLayer(frame),
    gridColumnSizes: [
      { type: "FIXED", value: 80 },
      { type: "FLEX", value: 2 },
    ],
    gridRowSizes: [{ type: "HUG" }, { type: "FLEX", value: 1 }],
    gridRowGap: 6,
    gridColumnGap: 10,
    children: [
      {
        ...liveLayer(tile),
        gridRowAnchorIndex: 1,
        gridColumnAnchorIndex: 0,
        gridRowSpan: 1,
        gridColumnSpan: 2,
        gridChildHorizontalAlign: "CENTER",
        gridChildVerticalAlign: "MAX",
      },
    ],
  };
  const nodes = await nodesToJSON(asSelection(root), settings);
  const html = await convertToCode(nodes, settings);
  for (const css of [
    "display: grid",
    "grid-template-columns: 80px minmax(0,2fr)",
    "fit-content(100%)",
    "row-gap: 6px",
    "column-gap: 10px",
    "grid-column: 1 / span 2",
    "grid-row: 2 / span 1",
    "justify-self: center",
    "align-self: end",
    "width: 100%",
  ])
    expect(html).toContain(css);
  const tw = await convertToCode(nodes, {
    ...settings,
    framework: "Tailwind",
    customTailwindPrefix: "tw",
  });
  expect(tw).toContain("tw:[grid-template-columns:80px_minmax(0,2fr)]");
  expect(tw).toContain("tw:[grid-column:1_/_span_2]");
  const composeOptions = { ...settings, framework: "Compose" as const };
  const composeNodes = await nodesToJSON(asSelection(root), composeOptions);
  expect(composeNodes[0].layoutMode).toBe("GRID");
  const kotlin = await convertToCode(composeNodes, composeOptions);
  expect(kotlin).toContain("column(80.dp)");
  expect(kotlin).toContain("minmax(0.dp, 2.fr)");
  expect(kotlin).toContain("row(GridTrackSize.Auto)");
  expect(kotlin).toContain("gap(row = 6.dp, column = 10.dp)");
  expect(kotlin).toMatch(
    /gridItem\(row = 2, column = 1, columnSpan = 2, alignment = Alignment.BottomCenter\)\s*\.fillMaxWidth\(\)\s*\.width\(0\.dp\)/,
  );
  expect(kotlin).not.toContain("absoluteOffset");
  const native = { ...settings, framework: "Flutter" as const };
  const nativeNodes = await nodesToJSON(asSelection(root), native);
  const dart = await convertToCode(nativeNodes, native);
  expect(dart).toContain("textDirection: TextDirection.ltr");
  expect(dart).toContain("columnSizes: [80.px, 2.fr]");
  expect(dart).toContain("rowSizes: [auto, 1.fr]");
  expect(dart).toContain("columnSpan: 2");
  expect(dart).toContain("Alignment(0, 1)");
  const swift = await convertToCode(nativeNodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain("columns: [.fixed(80), .flex(2)]");
  expect(swift).toContain("columns: 0..<2, rows: 1..<2");
  expect(swift).toContain("UnitPoint(x: 0.5, y: 1)");
});

it("keeps pixel leading and negative tracking in generated React text", async () => {
  vi.stubGlobal("figma", { mixed: Symbol() });
  const layer = caption("Tight");
  const nodes = await nodesToJSON(
    asSelection({
      ...layer,
      getStyledTextSegments: () =>
        layer.getStyledTextSegments().map((segment) => ({
          ...segment,
          lineHeight: { unit: "PIXELS", value: 23 },
          letterSpacing: { unit: "PIXELS", value: -0.8 },
        })),
    }),
    settings,
  );
  const jsx = await convertToCode(nodes, {
    ...settings,
    htmlGenerationMode: "jsx",
  });
  expect(jsx).toContain('lineHeight: "23px"');
  expect(jsx).toContain("letterSpacing: -0.80");
  const tw = await convertToCode(nodes, { ...settings, framework: "Tailwind" });
  expect(tw).toContain("tracking-[-0.80px]");
});

it("preserves styled runs, signed tracking and paragraph leading in native output", async () => {
  const text = caption("quiet morning");
  const nodes = await nodesToJSON(
    asSelection({
      ...text,
      getStyledTextSegments: () => [
        {
          ...style,
          start: 0,
          end: 5,
          characters: "quiet",
          fontWeight: 700,
          lineHeight: { unit: "PIXELS", value: 24 },
        },
        {
          ...style,
          start: 5,
          end: 13,
          characters: " morning",
          fontName: { family: "Georgia", style: "Italic" },
          letterSpacing: { unit: "PIXELS", value: -0.5 },
          lineHeight: { unit: "PIXELS", value: 24 },
        },
      ],
    }),
    settings,
  );
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
    swiftUIGenerationMode: "preview",
  });
  expect(swift).toContain('Text(verbatim: "quiet")');
  expect(swift).toContain('Text(verbatim: " morning")');
  expect(swift).toContain(".weight(.bold)");
  expect(swift).toContain('Font.custom("Georgia"');
  expect(swift).toContain(".italic()");
  expect(swift).toContain(".tracking(-0.50)");
  expect(swift).toContain("FigmaLineHeight(points: 24,");
  expect(swift).not.toContain(".lineSpacing(24)");
});

it("keeps floating layers out of native auto layout and flex parent data outside paint effects", async () => {
  const row = liveLayer({
    id: "row",
    type: "FRAME",
    name: "Status row",
    layoutMode: "HORIZONTAL",
    absoluteBoundingBox: box,
    paddingLeft: 4,
    paddingTop: 3,
    itemSpacing: 8,
    primaryAxisAlignItems: "SPACE_BETWEEN",
    children: [
      {
        id: "fill",
        type: "RECTANGLE",
        name: "Fill",
        absoluteBoundingBox: box,
        layoutSizingHorizontal: "FILL",
        layoutSizingVertical: "FILL",
        minWidth: 12,
        minHeight: 8,
        opacity: 0.5,
        fills: [solid],
      },
      {
        id: "badge",
        type: "RECTANGLE",
        name: "Badge",
        absoluteBoundingBox: { ...box, x: 40, y: 24 },
        layoutPositioning: "ABSOLUTE",
        fills: [solid],
      },
      {
        id: "icon",
        type: "RECTANGLE",
        name: "Icon",
        absoluteBoundingBox: box,
        fills: [solid],
      },
    ],
  });
  const nodes = await nodesToJSON(
    asSelection({ ...row, children: row.children.map(liveLayer) }),
    settings,
  );
  const compose = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  expect(compose).toMatch(
    /Row\([\s\S]*?\.absolutePadding\(left = 4\.dp, top = 3\.dp\)/,
  );
  expect(compose).toContain("Modifier.weight(1f)");
  expect(compose).toContain("LayerSlot(");
  expect(compose).toContain("atFrameOffset(30.dp, 4.dp)");
  const dart = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  expect(dart).not.toMatch(/\bspacing: 8/);
  expect(dart).toMatch(/FigmaLayerFlex\([\s\S]*Expanded\(\s*child: Opacity\(/);
  expect(dart).toMatch(/Positioned\(\s*left: 30,\s*top: 4,/);
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).not.toContain("Spacer(");
  expect(swift).toContain("distribution: .between");
  expect(swift).toContain("minimum: 12, fillCross: true");
  expect(swift).toContain(
    "FigmaFlowLayout.Origin.self, value: CGPoint(x: 26, y: 1)",
  );
  expect(swift).toContain(
    "minWidth: 12, maxWidth: .infinity, minHeight: 8, maxHeight: .infinity",
  );
});

it("compiles empty Flutter rows and keeps Wrap children free of flex parent data", async () => {
  const tile = {
    id: "tile",
    name: "Tile",
    type: "RECTANGLE",
    absoluteBoundingBox: { ...box, width: 24 },
    layoutSizingHorizontal: "FILL",
    fills: [solid],
  };
  const frame = {
    id: "wrap",
    name: "Wrap",
    type: "FRAME",
    layoutMode: "HORIZONTAL",
    absoluteBoundingBox: box,
    layoutWrap: "WRAP",
    primaryAxisSizingMode: "FIXED",
    children: [tile],
  };
  for (const visible of [false, true]) {
    const child = { ...tile, visible };
    const nodes = await nodesToJSON(
      asSelection({
        ...liveLayer({ ...frame, children: [child] }),
        children: [liveLayer(child)],
      }),
      settings,
    );
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "Flutter",
    });
    expect(code).toContain("Wrap(");
    expect(code).not.toContain("Expanded(");
    expect(code).not.toMatch(/\[\s*,/);
    expect(code.includes("width: 24")).toBe(visible);
  }
});

it("preserves ellipse shape, stroke width and signed shadow offsets in native exports", async () => {
  const shadow = {
    type: "DROP_SHADOW",
    visible: true,
    color: { r: 0, g: 0, b: 0, a: 0.25 },
    radius: 3,
    offset: { x: -6, y: -4 },
  };
  const ellipse = liveLayer({
    id: "oval",
    type: "ELLIPSE",
    name: "Oval",
    absoluteBoundingBox: box,
    fills: [solid],
    strokeAlign: "INSIDE",
    strokeWeight: 6,
    strokes: [solid],
    effects: [
      shadow,
      { ...shadow, offset: { x: 1, y: 2 } },
      { type: "LAYER_BLUR", radius: 2, visible: true },
    ],
  });
  const nodes = await nodesToJSON(asSelection(ellipse), settings);
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain(".clipShape(Ellipse())");
  expect(swift).toContain(".inset(by: 3)");
  expect(swift).toContain("lineWidth: 6");
  expect(swift.match(/\.shadow\(/g)).toHaveLength(2);
  expect(swift).toContain("x: -6, y: -4");
  expect(swift).toContain(".blur(radius: 2)");
  expect(swift).not.toContain(".blur(radius: 2))");
  const dart = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
    flutterGenerationMode: "fullApp",
  });
  expect(dart).toContain("import 'dart:ui' show ImageFilter;");
  expect(dart).toMatch(/\),\s*BoxShadow\(/);
});

it("preserves every visible Flutter text shadow with fractional geometry", async () => {
  const label = caption("Depth");
  const { document } = await label.exportAsync();
  const red = {
    type: "DROP_SHADOW",
    color: { r: 1, g: 0, b: 0, a: 0.5 },
    offset: { x: -1.5, y: 2.25 },
    radius: 3.75,
    spread: 4,
    visible: true,
  };
  const blue = {
    ...red,
    color: { r: 0, g: 0, b: 1, a: 1 },
    offset: { x: 4.5, y: -2.75 },
    radius: 7.25,
  };
  const nodes = await nodesToJSON(
    asSelection({
      ...label,
      exportAsync: async () => ({
        document: {
          ...document,
          effects: [red, { ...red, visible: false }, blue],
        },
      }),
    }),
    settings,
  );
  const dart = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  expect(dart.match(/\bShadow\(/g)).toHaveLength(2);
  expect(dart).toMatch(
    /0x80FF0000[\s\S]*blurRadius: 3.75[\s\S]*Offset\(-1.50, 2.25\)/,
  );
  expect(dart).toMatch(
    /0xFF0000FF[\s\S]*blurRadius: 7.25[\s\S]*Offset\(4.50, -2.75\)/,
  );
  expect(dart).not.toMatch(/withOpacity|spreadRadius/);
});

it.each([
  ["NONE", "ENDING", null, true],
  ["TRUNCATE", undefined, null, true],
  ["TRUNCATE", "DISABLED", 3, false],
] as const)(
  "uses the fixed text box height when %s/%s requests ellipsis",
  async (textAutoResize, textTruncation, maxLines, ellipsis) => {
    const label = caption("A long caption");
    const { document } = await label.exportAsync();
    const nodes = await nodesToJSON(
      asSelection({
        ...label,
        exportAsync: async () => ({
          document: {
            ...document,
            style: { ...style, textAutoResize, textTruncation, maxLines },
          },
        }),
      }),
      settings,
    );
    const dart = await convertToCode(nodes, {
      ...settings,
      framework: "Flutter",
    });
    expect(dart.includes("overflow: TextOverflow.ellipsis")).toBe(ellipsis);
    expect(dart.includes("maxLines: 2")).toBe(ellipsis);
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(swift.includes(".truncationMode(.tail)")).toBe(ellipsis);
    expect(swift.includes(".lineLimit(2)")).toBe(ellipsis);
  },
);

it("emits valid native font weights between the named weights", async () => {
  const text = caption("Medium");
  const nodes = await nodesToJSON(
    asSelection({
      ...text,
      getStyledTextSegments: () =>
        text.getStyledTextSegments().map((s) => ({ ...s, fontWeight: 525 })),
    }),
    settings,
  );
  expect(
    await convertToCode(nodes, { ...settings, framework: "Flutter" }),
  ).toContain("FontWeight(525)");
  expect(
    await convertToCode(nodes, { ...settings, framework: "SwiftUI" }),
  ).toContain(".weight(.medium)");
});

it("preserves Compose inline typography and casing in one text layout", async () => {
  const text = caption("save $5 TODAY");
  const nodes = await nodesToJSON(
    asSelection({
      ...text,
      getStyledTextSegments: () => [
        {
          ...style,
          characters: "save $5",
          start: 0,
          end: 7,
          textCase: "UPPER",
          fontWeight: 700,
          textDecoration: "UNDERLINE",
        },
        {
          ...style,
          characters: " TODAY",
          start: 7,
          end: 13,
          textCase: "LOWER",
          fontName: { family: "Inter", style: "Italic" },
          fontSize: 12,
          letterSpacing: { unit: "PIXELS", value: 1.5 },
          fills: [{ ...solid, color: { r: 1, g: 0, b: 0 } }],
        },
      ],
    }),
    settings,
  );
  const code = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
    composeGenerationMode: "screen",
  });
  expect(code).toContain("\nimport androidx.compose.ui.text.withStyle\n");
  expect(code.match(/\bText\(/g)).toHaveLength(1);
  expect(code).toContain("text = buildAnnotatedString {");
  expect(code).toMatch(
    /withStyle\(SpanStyle\([\s\S]*FontWeight.Bold[\s\S]*TextDecoration.Underline[\s\S]*append\("SAVE \\\$5"\)/,
  );
  expect(code).toMatch(
    /withStyle\(SpanStyle\([\s\S]*fontSize = 12.sp[\s\S]*FontStyle.Italic[\s\S]*Color\(0xFFFF0000\)[\s\S]*letterSpacing = 1.50.sp[\s\S]*append\(" today"\)/,
  );
});

it("passes Compose size limits to hugging frames and capped weighted children", async () => {
  const children = [
    {
      id: "capped",
      name: "Capped",
      type: "RECTANGLE",
      fills: [solid],
      absoluteBoundingBox: box,
      layoutSizingHorizontal: "FILL",
      minWidth: 20,
      maxWidth: 48,
    },
    {
      id: "uncapped",
      name: "Uncapped",
      type: "RECTANGLE",
      fills: [solid],
      absoluteBoundingBox: box,
      layoutSizingHorizontal: "FILL",
    },
  ];
  const doc = {
    id: "row",
    name: "Bounded",
    type: "FRAME",
    absoluteBoundingBox: box,
    layoutMode: "HORIZONTAL",
    layoutSizingVertical: "HUG",
    minHeight: 50,
    maxHeight: 64,
    children,
  };
  const nodes = await nodesToJSON(
    asSelection({ ...liveLayer(doc), children: children.map(liveLayer) }),
    settings,
  );
  const code = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  expect(code).toMatch(
    /Modifier\s*\.heightIn\(min = 50\.dp, max = 64\.dp\)\s*\.width\(120\.dp\)/,
  );
  expect(code).toMatch(
    /widthIn\(min = 20\.dp, max = 48\.dp\)\s*\.fillMaxWidth\(\)/,
  );
  expect(code).toContain(
    "listOf(20f, 0f), listOf(48f, Float.POSITIVE_INFINITY)",
  );
  expect(code).toContain("Modifier.width(fillSizes[0].dp)");
  expect(code).toContain("Modifier.width(fillSizes[1].dp)");
});

it("keeps bottom-aligned mixed text inline and clamps the paragraph once", async () => {
  const layer = caption("Take  2");
  const nodes = await nodesToJSON(
    asSelection({
      ...layer,
      exportAsync: async () => {
        const { document } = await layer.exportAsync();
        return {
          document: {
            ...document,
            maxWidth: 100,
            style: {
              ...style,
              textAlignVertical: "BOTTOM",
              textTruncation: "ENDING",
              maxLines: 2,
              lineHeightPx: 18.4,
            },
          },
        };
      },
      getStyledTextSegments: () => [
        { ...style, characters: "Take  ", start: 0, end: 6 },
        {
          ...style,
          characters: "2",
          start: 6,
          end: 7,
          fontWeight: 525,
          fontSize: 12,
          letterSpacing: { unit: "PIXELS", value: 1.4 },
          fontName: { family: "Inter", style: "Italic" },
          openTypeFeatures: { SUPS: true },
        },
      ],
    }),
    settings,
  );
  for (const htmlGenerationMode of [
    "html",
    "jsx",
    "svelte",
    "styled-components",
  ] as const) {
    const code = await convertToCode(nodes, {
      ...settings,
      htmlGenerationMode,
    });
    expect(code).toMatch(/align-content: end|alignContent: "end"/);
    expect(code).toContain("pre-wrap");
    expect(code).toMatch(/line-height: 18px|lineHeight: "18px"/);
    expect(code.match(/-webkit-line-clamp|WebkitLineClamp/g)).toHaveLength(1);
    expect(code).toContain(
      htmlGenerationMode === "styled-components" ? "styled.sup" : "<sup",
    );
  }
  const flutter = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  expect(flutter).toMatch(
    /ConstrainedBox\(\s*constraints: BoxConstraints\(maxWidth: 100\),\s*child: SizedBox/,
  );
  expect(flutter.match(/maxLines: 2/g)).toHaveLength(1);
  expect(flutter).toContain("overflow: TextOverflow.ellipsis");
  expect(flutter).toContain("alignment: Alignment.bottomLeft");
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain(
    ".frame(width: 100, height: 40, alignment: .bottomLeading)",
  );
  expect(swift.match(/\.lineLimit\(2\)/g)).toHaveLength(1);
  const tailwind = await convertToCode(nodes, {
    ...settings,
    framework: "Tailwind",
    roundTailwindValues: false,
    useTailwind4: true,
    customTailwindPrefix: "tw-",
  });
  for (const utility of [
    "content-end",
    "whitespace-pre-wrap",
    "italic",
    "tracking-[1.40px]",
    "leading-4.5",
    "align-super",
    "font-[number:525]",
  ])
    expect(tailwind).toContain("tw:" + utility);
  expect(tailwind).toMatch(/<span className="tw:line-clamp-2"><span/);
  expect(tailwind.match(/line-clamp/g)).toHaveLength(1);
});

it("sizes auto-width web text to its longest line and keeps design width limits", async () => {
  const text = caption("A wide caption\nShort");
  const { document } = await text.exportAsync();
  const nodes = await nodesToJSON(
    asSelection({
      ...text,
      exportAsync: async () => ({
        document: {
          ...document,
          style: { ...style, textAutoResize: "WIDTH_AND_HEIGHT" },
          maxWidth: 96,
        },
      }),
    }),
    settings,
  );
  const html = await convertToCode(nodes, settings);
  expect(html).toContain("width: max-content; max-width: 96px");
  const preview = await generateHTMLPreview(nodes, settings);
  expect(preview.content).toContain("width: max-content; max-width: 96px");
  const tailwind = await convertToCode(nodes, {
    ...settings,
    framework: "Tailwind",
    roundTailwindValues: false,
  });
  expect(tailwind).toContain("w-max max-w-24");
});

it.each(["snippet", "stateless", "fullApp"] as const)(
  "keeps mixed-size Flutter selections compact and aligned to the start in %s",
  async (flutterGenerationMode) => {
    const narrow = caption("Narrow");
    const { document } = await narrow.exportAsync();
    const nodes = await nodesToJSON(
      asSelection(caption("Wide")).concat(
        asSelection({
          ...liveLayer({
            ...document,
            id: "narrow",
            absoluteBoundingBox: { ...box, width: 48 },
          }),
          getStyledTextSegments: narrow.getStyledTextSegments,
        }),
      ),
      settings,
    );
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "Flutter",
      flutterGenerationMode,
    });
    expect(code).toMatch(
      /Column\(\s*mainAxisSize: MainAxisSize.min,\s*crossAxisAlignment: CrossAxisAlignment.start,/,
    );
  },
);

it("preserves left-aligned paragraphs when exported into a styled host", async () => {
  const nodes = await nodesToJSON(
    asSelection(caption("First line\nSecond")),
    settings,
  );
  const html = await convertToCode(nodes, settings);
  const tailwind = await convertToCode(nodes, {
    ...settings,
    framework: "Tailwind",
  });
  const compose = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  const flutter = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(html).toContain("text-align: left");
  expect(tailwind).toContain("text-left");
  expect(compose).toContain("textAlign = TextAlign.Left");
  expect(flutter).toContain("textAlign: TextAlign.left");
  expect(swift).toContain(".multilineTextAlignment(.leading)");
});

it.each([
  ["INSIDE", [8, 3], "border", "dashed"],
  ["CENTER", [8, 3], "outline", "dashed"],
  ["OUTSIDE", [0, 0], "outline", "solid"],
] as const)(
  "keeps a %s %j shape stroke %s %s in web exports",
  async (strokeAlign, dashPattern, property, lineStyle) => {
    const nodes = await nodesToJSON(
      asSelection(
        liveLayer({
          id: "stroke",
          name: "Stroke",
          type: "RECTANGLE",
          absoluteBoundingBox: box,
          strokes: [solid],
          strokeAlign,
          strokeWeight: 3,
          dashPattern,
        }),
      ),
      settings,
    );
    const html = await convertToCode(nodes, settings);
    expect(html).toContain(`${property}: 3px black ${lineStyle}`);
    for (const useTailwind4 of [true, false]) {
      const code = await convertToCode(nodes, {
        ...settings,
        framework: "Tailwind",
        useTailwind4,
        customTailwindPrefix: "tw-",
      });
      const dashedUtility = `${useTailwind4 ? "tw:" : "tw-"}${property}-dashed`;
      expect(code.includes(dashedUtility)).toBe(lineStyle === "dashed");
    }
  },
);

it.each([true, false])(
  "uses non-scrolling frame clipping in web exports when clipsContent is %s",
  async (clipsContent) => {
    const child = {
      id: "child",
      name: "Overflow",
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, width: 140 },
      fills: [solid],
    };
    const frame = {
      ...liveLayer({
        id: "frame",
        name: "Frame",
        type: "FRAME",
        layoutMode: "NONE",
        absoluteBoundingBox: box,
        children: [child],
        clipsContent,
      }),
      children: [liveLayer(child)],
    };
    const nodes = await nodesToJSON(asSelection(frame), settings);
    const html = await convertToCode(nodes, settings);
    const tailwind = await convertToCode(nodes, {
      ...settings,
      framework: "Tailwind",
    });
    expect(html.includes("overflow: clip")).toBe(clipsContent);
    expect(tailwind.includes("overflow-clip")).toBe(clipsContent);
  },
);

it("keeps a wide ellipse and its inside stroke within the design bounds", async () => {
  const nodes = await nodesToJSON(
    asSelection(
      liveLayer({
        id: "ov",
        type: "ELLIPSE",
        name: "Oval",
        absoluteBoundingBox: box,
        strokes: [solid],
        fills: [solid],
        strokeWeight: 4,
        strokeAlign: "INSIDE",
      }),
    ),
    settings,
  );
  const html = await convertToCode(nodes, settings);
  expect(html).toContain("border-radius: 50%");
  expect(html).toContain("box-sizing: border-box");
  expect(
    await convertToCode(nodes, { ...settings, framework: "Tailwind" }),
  ).toContain("rounded-[50%]");
});

it("keeps linear gradient handles, stop positions, and opacity in native exports", async () => {
  const layer = liveLayer({
    id: "gradient",
    type: "RECTANGLE",
    name: "Gradient tile",
    absoluteBoundingBox: box,
    fills: [
      {
        type: "GRADIENT_LINEAR",
        opacity: 0.5,
        gradientHandlePositions: [
          { x: 0.25, y: 0.5 },
          { x: 0.75, y: 1.1 },
          // Keep this cross axis perpendicular in the 120 × 40 layer.
          { x: 0.2, y: 0.875 },
        ],
        gradientStops: [
          { position: 0, color: { r: 1, g: 0, b: 0, a: 0.5 } },
          { position: 0.2345, color: { r: 0, g: 1, b: 0, a: 1 } },
          { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } },
        ],
      },
    ],
  });
  const nodes = await nodesToJSON(asSelection(layer), settings);
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain("LinearGradient(stops:");
  expect(swift).toContain(
    "startPoint: UnitPoint(x: 0.25, y: 0.5), endPoint: UnitPoint(x: 0.75, y: 1.1)",
  );
  expect(swift).toContain(
    "Color(red: 1, green: 0, blue: 0).opacity(0.25), location: 0",
  );
  expect(swift).toContain("location: 0.2345");
  const dart = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  expect(dart).toContain("begin: Alignment(-0.50, 0)");
  expect(dart).toContain("end: Alignment(0.50, 1.20)");
  expect(dart).toContain("stops: [0, 0.2345, 1]");
  expect(dart).toContain("const Color(0x40FF0000)");
  const compose = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  expect(compose).toContain("LinearGradientShader(");
  expect(compose).toContain(
    "from = Offset(size.width * 0.25f, size.height * 0.5f)",
  );
  expect(compose).toContain(
    "to = Offset(size.width * 0.75f, size.height * 1.1f)",
  );
  expect(compose).toContain("colorStops = listOf(0f, 0.2345f, 1f)");
  expect(compose).toContain("Color(0x40FF0000)");
});

it("exports both Flutter radial axes and only includes the helper for ellipses", async () => {
  const render = async (
    width: number,
    crossY: number,
    mode: "snippet" | "stateless" = "snippet",
  ) => {
    const shape = liveLayer({
      id: "radial",
      name: "Radial",
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, width, height: 80 },
      fills: [
        {
          type: "GRADIENT_RADIAL",
          gradientHandlePositions: [
            { x: 0.5, y: 0.5 },
            { x: 1, y: 0.5 },
            { x: 0.5, y: crossY },
          ],
          gradientStops: [
            { position: 0, color: { r: 1, g: 0, b: 0, a: 1 } },
            { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } },
          ],
        },
      ],
    });
    const nodes = await nodesToJSON(asSelection(shape), settings);
    return renderSelection(nodes, {
      ...settings,
      framework: "Flutter",
      flutterGenerationMode: mode,
    });
  };
  const circle = await render(80, 1);
  expect(circle.code).toContain("radius: 0.50");
  expect(circle.files).toEqual([]);
  const ellipse = await render(80, 0.75);
  expect(ellipse.code).toContain(
    "transform: const FigmaRadialTransform(Alignment(0, 0), Offset(0.50, 0), Offset(0, 0.25))",
  );
  expect(ellipse.files.map((file) => file.name)).toEqual([
    "figma_radial_transform.dart",
  ]);
  const rectangular = await render(160, 1, "stateless");
  expect(rectangular.code).toContain(
    "class FigmaRadialTransform extends GradientTransform",
  );
  expect(rectangular.files).toEqual([]);
});

it("keeps an off-center radial gradient and rotates an angular gradient once", async () => {
  const gradient = {
    opacity: 0.5,
    gradientHandlePositions: [
      { x: 0.25, y: 0.75 },
      { x: 0.25, y: 1.15 },
      { x: 0.05, y: 0.75 },
    ],
    gradientStops: [
      { position: 0, color: { r: 1, g: 0, b: 0, a: 0.5 } },
      { position: 0.1234, color: { r: 0, g: 1, b: 0, a: 1 } },
      { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } },
    ],
  };
  const shape = (type: "GRADIENT_RADIAL" | "GRADIENT_ANGULAR") =>
    liveLayer({
      id: type,
      name: type,
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      fills: [{ ...gradient, type }],
    });
  const radial = await nodesToJSON(
    asSelection(shape("GRADIENT_RADIAL")),
    settings,
  );
  const angular = await nodesToJSON(
    asSelection(shape("GRADIENT_ANGULAR")),
    settings,
  );
  const radialDart = await convertToCode(radial, {
    ...settings,
    framework: "Flutter",
  });
  expect(radialDart).toContain("RadialGradient(");
  expect(radialDart).toContain("center: Alignment(-0.50, 0.50)");
  expect(radialDart).toContain(
    "FigmaRadialTransform(Alignment(-0.50, 0.50), Offset(0, 0.40), Offset(-0.20, 0))",
  );
  expect(radialDart).toContain("stops: [0, 0.1234, 1]");
  expect(radialDart).toContain("const Color(0x40FF0000)");
  const sweepDart = await convertToCode(angular, {
    ...settings,
    framework: "Flutter",
  });
  expect(sweepDart).toContain("center: Alignment(-0.50, 0.50)");
  expect(sweepDart).toContain("startAngle: 1.5707963267948966");
  expect(sweepDart).toContain("endAngle: 7.853981633974483");
  expect(sweepDart).toContain("tileMode: TileMode.repeated");
  expect(sweepDart).toContain("stops: [0, 0.1234, 1]");
  expect(sweepDart).toContain("const Color(0x40FF0000)");
  expect(sweepDart).not.toContain("GradientRotation");
  const compose = await convertToCode(radial, {
    ...settings,
    framework: "Compose",
  });
  expect(compose).toContain("RadialGradientShader(");
  expect(compose).toContain(
    "val center = Offset(size.width * 0.25f, size.height * 0.75f)",
  );
  expect(compose).toContain(
    "Offset(size.width * 0.05f, size.height * 0.75f) - center",
  );
  expect(compose).toContain("colorStops = listOf(0f, 0.1234f, 1f)");
});

it.each([
  [false, false],
  [false, true],
  [true, false],
  [true, true],
] as const)(
  "keeps SwiftUI rounded backgrounds independent of child clipping (uneven=%s, clips=%s)",
  async (uneven, clipsContent) => {
    const child = {
      id: "overflow",
      name: "Overflow",
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, x: box.x + 106, width: 28 },
      fills: [{ ...solid, color: { r: 1, g: 0, b: 0 } }],
    };
    const doc = {
      id: "panel",
      name: "Rounded Panel",
      type: "FRAME",
      absoluteBoundingBox: box,
      children: [child],
      clipsContent,
      fills: [solid],
      strokes: [solid],
      strokeWeight: 4,
      strokeAlign: "OUTSIDE",
      ...(uneven
        ? { rectangleCornerRadii: [18, 0, 4, 10] }
        : { cornerRadius: 12 }),
    };
    const frame = { ...liveLayer(doc), children: [liveLayer(child)] };
    const nodes = await nodesToJSON(asSelection(frame), settings);
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
      swiftUIGenerationMode: "struct",
    });
    const shape = uneven
      ? "FigmaRoundedRectangle(topLeft: 18, topRight: 0, bottomRight: 4, bottomLeft: 10)"
      : "RoundedRectangle(cornerRadius: 12)";
    expect(swift).toContain(shape + ".fill(.black)");
    expect(swift).toContain(shape + "\n");
    expect(swift).toContain(".inset(by: -2)");
    expect(swift.includes(".clipShape(")).toBe(clipsContent);
    expect(
      swift.includes("struct FigmaRoundedRectangle: InsettableShape"),
    ).toBe(uneven);
    expect(swift).not.toContain(".cornerRadius(");
  },
);

it("reports zero preview bounds for an empty selection", async () => {
  expect((await generateHTMLPreview([], settings)).size).toEqual({
    width: 0,
    height: 0,
  });
});

it("preserves a zero-height frame as the origin of its overhanging children", async () => {
  const children = [
    {
      id: "badge",
      name: "Badge",
      type: "RECTANGLE",
      absoluteBoundingBox: {
        x: box.x + 7,
        y: box.y - 5,
        width: 24,
        height: 16,
      },
      fills: [solid],
    },
    {
      id: "zero",
      name: "Zero Width",
      type: "RECTANGLE",
      absoluteBoundingBox: { x: box.x, y: box.y, width: 0, height: 12 },
    },
  ];
  const frame = {
    ...liveLayer({
      id: "anchor",
      name: "Anchor",
      type: "FRAME",
      layoutMode: "NONE",
      absoluteBoundingBox: { ...box, height: 0 },
      children,
    }),
    children: children.map(liveLayer),
  };
  const nodes = await nodesToJSON(asSelection(frame), settings);
  const html = await convertToCode(nodes, {
    ...settings,
    showLayerNames: true,
  });
  expect(html).toMatch(
    /data-layer="Anchor"[^>]*height: 0px[^>]*position: relative/,
  );
  expect(html).toMatch(
    /data-layer="Badge"[^>]*left: 7px; top: -5px; position: absolute/,
  );
  const styled = await convertToCode(nodes, {
    ...settings,
    htmlGenerationMode: "styled-components",
  });
  expect(styled).toMatch(
    /<StyledAnchor[^>]*>[\s\S]*<StyledBadge[\s\S]*<StyledZeroWidth[\s\S]*<\/StyledAnchor>/,
  );
  const compose = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  expect(compose).toContain(
    "modifier = Modifier\n        .width(120.dp)\n        .height(0.dp)",
  );
  expect(compose).toContain("absoluteOffset(x = 7.dp, y = -5.dp)");
  expect(compose).toContain(
    [
      "    Box(",
      "        modifier = Modifier",
      "            .wrapContentSize(AbsoluteAlignment.TopLeft, unbounded = true)",
      "            .absoluteOffset(x = 0.dp, y = 0.dp)",
      "    ) {",
      "        Spacer(",
      "            modifier = Modifier",
      "                .width(0.dp)",
      "                .height(12.dp)",
      "        )",
      "    }",
    ].join("\n"),
  );
});

it("centers one painted stroke on a zero-height line", async () => {
  const layer = liveLayer({
    id: "rule",
    type: "LINE",
    name: "Rule",
    absoluteBoundingBox: { ...box, height: 0 },
    strokes: [solid],
    strokeWeight: 4,
    strokeAlign: "CENTER",
  });
  const nodes = await nodesToJSON(
    asSelection({ ...layer, dashPattern: [3, 2] }),
    settings,
  );
  const html = await convertToCode(nodes, settings);
  expect(html).toContain(
    'stroke="black" stroke-width="4" stroke-dasharray="3 2"',
  );
  expect(html).toContain("translateY(-50%)");
  expect(html).not.toContain("outline:");
  const tw = await convertToCode(nodes, { ...settings, framework: "Tailwind" });
  expect(tw).toContain(
    'stroke="currentColor" strokeWidth="4" strokeDasharray="3 2"',
  );
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain(".frame(width: 120, height: 0)");
  expect(swift).toContain(
    "path.addLine(to: CGPoint(x: geometry.size.width, y: 0))",
  );
  expect(swift).toContain(
    ".stroke(.black, style: StrokeStyle(lineWidth: 4, dash: [3, 2]))",
  );
  const compose = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  expect(compose).toMatch(
    /Modifier\s*\.width\(120\.dp\)\s*\.height\(0\.dp\)\s*\.drawBehind/,
  );
  expect(compose.match(/drawLine\(/g)).toHaveLength(1);
  expect(compose).toContain("strokeWidth = 4.dp.toPx()");
  expect(compose).toContain(
    "dashPathEffect(floatArrayOf(3.dp.toPx(), 2.dp.toPx()))",
  );
  const dart = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  expect(dart).toMatch(/width: 120,\s+height: 0,/);
  expect(dart).toMatch(/top: -2,\s+height: 4,\s+child: CustomPaint/);
  expect(dart).toContain(
    "FigmaLinePainter(Colors.black, const [3, 2], StrokeCap.butt)",
  );
  expect(dart).not.toContain("Border.all(");
});

it("keeps Compose line opacity on its stroke and normalizes odd dash lists", async () => {
  const line = liveLayer({
    id: "dashed",
    type: "LINE",
    name: "Dashed",
    opacity: 0.5,
    absoluteBoundingBox: { ...box, height: 0 },
    strokes: [solid],
    strokeWeight: 2,
  });
  const nodes = await nodesToJSON(
    asSelection({ ...line, dashPattern: [3, 2, 1] }),
    settings,
  );
  const compose = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  expect(compose).toContain("alpha = 0.5f");
  expect(compose).not.toContain("Modifier.alpha(");
  expect(compose).toContain(
    "floatArrayOf(3.dp.toPx(), 2.dp.toPx(), 1.dp.toPx(), 3.dp.toPx(), 2.dp.toPx(), 1.dp.toPx())",
  );
});

it("keeps the Flutter paint bounds large enough for round line ends and dots", async () => {
  const line = liveLayer({
    id: "dotted",
    type: "LINE",
    name: "Dotted",
    absoluteBoundingBox: { ...box, height: 0 },
    strokeWeight: 4,
    strokeCap: "ROUND",
    dashPattern: [0, 8],
    strokes: [solid],
  });
  const options = { ...settings, framework: "Flutter" } as const;
  const { code, diagnostics } = await renderSelection(
    await nodesToJSON(asSelection(line), options),
    options,
  );
  expect(code).toMatch(/left: -2,\s+right: -2,\s+top: -2,\s+height: 4,/);
  expect(code).toContain(
    "FigmaLinePainter(Colors.black, const [0, 8], StrokeCap.round)",
  );
  expect(diagnostics).toEqual([]);
});

it("keeps web line caps and zero-length dashes in HTML and React exports", async () => {
  const line = liveLayer({
    id: "dotted-web",
    type: "LINE",
    name: "Dotted",
    absoluteBoundingBox: { ...box, height: 0 },
    strokeWeight: 4,
    strokeCap: "ROUND",
    dashPattern: [0, 8],
    strokes: [solid],
  });
  const nodes = await nodesToJSON(asSelection(line), settings);
  const html = await renderSelection(nodes, settings);
  const tailwind = await renderSelection(nodes, {
    ...settings,
    framework: "Tailwind",
    tailwindGenerationMode: "jsx",
  });
  expect(html.code).toContain('stroke-linecap="round" stroke-dasharray="0 8"');
  expect(tailwind.code).toContain(
    'strokeLinecap="round" strokeDasharray="0 8"',
  );
  expect(html.diagnostics).toEqual([]);
  expect(tailwind.diagnostics).toEqual([]);
  expect((await generateHTMLPreview(nodes, settings)).viewport).toEqual({
    width: 124,
    height: 4,
  });
});

it("keeps centered and end-pinned fixed children relative to their Compose parent", async () => {
  const child = {
    id: "badge",
    name: "Badge",
    type: "RECTANGLE",
    fills: [solid],
    absoluteBoundingBox: {
      x: box.x + 40,
      y: box.y + 10,
      width: 30,
      height: 12,
    },
    constraints: { horizontal: "CENTER", vertical: "MAX" },
  };
  const frame = liveLayer({
    id: "panel",
    name: "Panel",
    type: "FRAME",
    layoutMode: "NONE",
    absoluteBoundingBox: box,
    children: [child],
  });
  const options = { ...settings, framework: "Compose" } as const;
  const nodes = await nodesToJSON(
    asSelection({ ...frame, children: [liveLayer(child)] }),
    options,
  );
  const { code, diagnostics } = await renderSelection(nodes, options);
  expect(code).toMatch(/Modifier\s*\.align\(Alignment.BottomCenter\)/);
  expect(code).toContain("absoluteOffset(x = -5.dp, y = -18.dp)");
  expect(diagnostics).toEqual([]);
});

it.each([
  ["INSIDE", 4, 6, 0, 0],
  ["CENTER", 2, 3, 2, 3],
  ["OUTSIDE", 0, 0, 4, 6],
] as const)(
  "preserves uneven square borders with %s alignment in Compose and SwiftUI",
  async (strokeAlign, topInset, rightInset, topOutset, rightOutset) => {
    const layer = liveLayer({
      id: "square",
      name: "Square corner panel",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      strokes: [solid],
      strokeWeight: 4,
      strokeAlign,
      individualStrokeWeights: { top: 4, bottom: 2, left: 0, right: 6 },
    });
    const nodes = await nodesToJSON(asSelection(layer), settings);
    const compose = await renderSelection(nodes, {
      ...settings,
      framework: "Compose",
    });
    const swift = await renderSelection(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(compose.code).toContain("PathFillType.EvenOdd");
    expect(compose.code).toContain(`innerTop = ${topInset}.dp.toPx()`);
    expect(compose.code).toContain(
      `innerRight = size.width - ${rightInset}.dp.toPx()`,
    );
    expect(compose.code).toContain(
      `Rect(0.dp.toPx(), ${-topOutset}.dp.toPx(), size.width + ${rightOutset}.dp.toPx()`,
    );
    expect(swift.code).toContain("FillStyle(eoFill: true)");
    expect(swift.code).toContain(
      `CGRect(x: 0, y: ${-topOutset}, width: width + ${rightOutset}`,
    );
    expect(swift.code).toContain(`innerWidth = width - ${rightInset}`);
    expect(swift.code).toContain(
      `CGRect(x: 0, y: ${topInset}, width: innerWidth`,
    );
    expect(compose.diagnostics).toEqual([]);
    expect(swift.diagnostics).toEqual([]);
  },
);

describe("export precision", () => {
  const rectangle = (properties: Record<string, unknown> = {}) =>
    liveLayer({
      id: "rect",
      type: "RECTANGLE",
      name: "Tile",
      absoluteBoundingBox: box,
      fills: [solid],
      ...properties,
    });
  const exact = {
    ...settings,
    framework: "Tailwind",
    roundTailwindValues: false,
  } as const;

  it.each([0.25, -12.75])("preserves a %s degree rotation", async (degrees) => {
    const nodes = await nodesToJSON(
      asSelection(rectangle({ rotation: (degrees * Math.PI) / 180 })),
      settings,
    );
    const dart = await convertToCode(nodes, {
      ...settings,
      framework: "Flutter",
    });
    const radians = /Matrix4\.rotationZ\(([-.0-9e]+)\)/.exec(dart)?.[1];
    expect(Number(radians)).toBeCloseTo((degrees * Math.PI) / 180, 7);
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(swift).toContain(
      `.rotationEffect(.degrees(${degrees}), anchor: .topLeading)`,
    );
    const compose = await convertToCode(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(compose).toContain(`rotationZ = ${degrees}f`);
    expect(compose).toContain("transformOrigin = TransformOrigin(0f, 0f)");
    expect(await convertToCode(nodes, settings)).toContain(
      `rotate(${degrees.toFixed(2)}deg)`,
    );
    expect(await convertToCode(nodes, exact)).toContain(
      `rotate-[${degrees.toFixed(2)}deg]`,
    );
  });

  it("rotates a positioned SwiftUI child before translating to its parent coordinates", async () => {
    const tile = (await rectangle().exportAsync()).document;
    const frame = liveLayer({
      id: "frame",
      name: "Frame",
      type: "FRAME",
      layoutMode: "NONE",
      absoluteBoundingBox: box,
      children: [tile],
    });
    const nodes = await nodesToJSON(
      asSelection({
        ...frame,
        children: [
          {
            ...liveLayer(tile),
            absoluteTransform: [
              [0, -1, 17],
              [1, 0, 24],
            ],
          },
        ],
      }),
      settings,
    );
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(swift).toMatch(
      /rotationEffect\(\.degrees\(90\), anchor: \.topLeading\)\s*\.offset\(x: 7, y: 4\)/,
    );
  });

  it("keeps off-scale gap and padding values in design pixels with a custom root font size", async () => {
    const child = rectangle();
    const frame = liveLayer({
      id: "row",
      name: "Row",
      type: "FRAME",
      layoutMode: "HORIZONTAL",
      absoluteBoundingBox: box,
      children: [(await child.exportAsync()).document],
      paddingLeft: 11,
      paddingRight: 11,
      paddingTop: 11,
      paddingBottom: 11,
      itemSpacing: 13,
    });
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: [child] }),
      settings,
    );
    const code = await convertToCode(nodes, { ...exact, baseFontSize: 14 });
    expect(code).toContain("p-[11px]");
    expect(code).toContain("gap-[13px]");
  });

  it("preserves layer and paint opacity with rounding disabled", async () => {
    const nodes = await nodesToJSON(
      asSelection(
        rectangle({ opacity: 0.37, fills: [{ ...solid, opacity: 0.18 }] }),
      ),
      settings,
    );
    const code = await convertToCode(nodes, exact);
    expect(code).toContain("opacity-[37%]");
    expect(code).toContain("/[18%]");
  });

  const shadow = {
    type: "DROP_SHADOW",
    visible: true,
    offset: { x: 2, y: 3 },
    radius: 7,
    spread: 1,
    color: { r: 0, g: 0, b: 0, a: 1 },
  };
  it("keeps default-visible text and backdrop blur aligned with shape blur", async () => {
    const effects = [
      { type: "LAYER_BLUR", radius: 16 },
      { type: "BACKGROUND_BLUR", radius: 16 },
    ];
    const text = caption("Blur");
    const { document } = await text.exportAsync();
    for (const layer of [
      rectangle({ effects }),
      {
        ...text,
        exportAsync: async () => ({ document: { ...document, effects } }),
      },
    ]) {
      const nodes = await nodesToJSON(asSelection(layer), settings);
      const html = await convertToCode(nodes, settings);
      expect(html).toContain("filter: blur(8px)");
      expect(html).toContain("backdrop-filter: blur(8px)");
      const tw = await convertToCode(nodes, { ...exact, useTailwind4: false });
      expect(tw).toMatch(/\sblur(?:\s|")/);
      expect(tw).toMatch(/\sbackdrop-blur(?:\s|")/);
    }
  });

  it("keeps asymmetric Auto Layout padding when the REST export omits the zero left edge", async () => {
    const child = rectangle();
    const frame = liveLayer({
      id: "panel",
      type: "FRAME",
      name: "Panel",
      absoluteBoundingBox: box,
      layoutMode: "VERTICAL",
      paddingRight: 12,
      paddingTop: 8,
      children: [(await child.exportAsync()).document],
    });
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: [child] }),
      settings,
    );
    const html = await convertToCode(nodes, settings);
    expect(html).toContain("padding-right: 12px");
    expect(html).toContain("padding-top: 8px");
    const tw = await convertToCode(nodes, exact);
    expect(tw).toContain("pr-3");
    expect(tw).toContain("pt-2");
  });

  it("exports blur without painting an extra shadow", async () => {
    const nodes = await nodesToJSON(
      asSelection(
        rectangle({
          effects: [{ type: "LAYER_BLUR", visible: true, radius: 8 }],
        }),
      ),
      settings,
    );
    const code = await convertToCode(nodes, settings);
    expect(code).toContain("filter: blur(");
    expect(code).not.toContain("box-shadow");
  });
  it("keeps visible shadow layers in one ordered Tailwind utility", async () => {
    const nodes = await nodesToJSON(
      asSelection(
        rectangle({
          effects: [
            { ...shadow, type: "INNER_SHADOW" },
            { ...shadow, visible: false, radius: 99 },
            shadow,
          ],
        }),
      ),
      settings,
    );
    const code = await convertToCode(nodes, exact);
    expect(code).not.toContain("99px");
    expect(code.match(/shadow-\[/g)).toHaveLength(1);
    expect(code).toMatch(/shadow-\[[^\]]*inset[^\]]*,[^\]]*2px_3px/);
  });
});

it.each(["HORIZONTAL", "VERTICAL"])(
  "keeps fixed children at their design size in an overflowing %s layout",
  async (layoutMode) => {
    const tile = {
      id: "tile",
      name: "Tile",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      layoutSizingHorizontal: "FIXED",
      layoutSizingVertical: "FIXED",
    };
    const fill = {
      ...tile,
      id: "fill",
      name: "Fill",
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "FILL",
    };
    const children = [tile, fill];
    const frame = liveLayer({
      id: "frame",
      name: "Frame",
      type: "FRAME",
      layoutMode,
      children,
      absoluteBoundingBox: box,
    });
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: children.map(liveLayer) }),
      settings,
    );
    expect(
      (await convertToCode(nodes, settings)).match(/flex-shrink: 0/g),
    ).toHaveLength(1);
    expect(
      (
        await convertToCode(nodes, { ...settings, framework: "Tailwind" })
      ).match(/shrink-0/g),
    ).toHaveLength(1);
  },
);

describe("fill sizing inside auto layout", () => {
  it.each(["HORIZONTAL", "VERTICAL"] as const)(
    "uses available space and honors explicit minimums in a %s container",
    async (mode) => {
      const horizontal = mode === "HORIZONTAL";
      const min = horizontal ? "minWidth" : "minHeight";
      const child = {
        id: "a",
        name: "Fill",
        type: "RECTANGLE",
        absoluteBoundingBox: box,
        layoutSizingHorizontal: horizontal ? "FILL" : "FIXED",
        layoutSizingVertical: horizontal ? "FIXED" : "FILL",
        opacity: 0.5,
      };
      const children = [child, { ...child, id: "b", [min]: 24 }];
      const frame = liveLayer({
        id: "frame",
        type: "FRAME",
        name: "Cart",
        layoutMode: mode,
        absoluteBoundingBox: box,
        children,
        primaryAxisAlignItems: "SPACE_BETWEEN",
      });
      const nodes = await nodesToJSON(
        asSelection({ ...frame, children: children.map(liveLayer) }),
        settings,
      );
      const html = await convertToCode(nodes, settings);
      const property = horizontal ? "min-width" : "min-height";
      expect(html.match(new RegExp(property + ": 0px", "g"))).toHaveLength(1);
      expect(html).toContain(property + ": 24px");
      const tw = await convertToCode(nodes, {
        ...settings,
        framework: "Tailwind",
      });
      expect(
        tw.match(new RegExp(horizontal ? "min-w-0" : "min-h-0", "g")),
      ).toHaveLength(1);
      expect(tw).toContain(horizontal ? "min-w-6" : "min-h-6");

      const code = await convertToCode(nodes, {
        ...settings,
        framework: "Compose",
      });
      expect(code).toMatch(horizontal ? /\bRow\(/ : /\bColumn\(/);
      expect(code).toContain(
        horizontal
          ? "Arrangement.Absolute.SpaceBetween"
          : "Arrangement.SpaceBetween",
      );
      expect(code).toContain("listOf(0f, 24f)");
      expect(code.match(/fillSizes\[\d+\]/g)).toHaveLength(2);
      expect(code).toContain("Modifier.alpha(0.50f)");
    },
  );
});

it.each([
  ["NONE", "DISABLED", undefined],
  ["HEIGHT", "ENDING", 2],
  ["WIDTH_AND_HEIGHT", "DISABLED", undefined],
] as const)(
  "honors %s text dimensions, line limits and font metrics in Compose",
  async (textAutoResize, textTruncation, maxLines) => {
    const text = caption("First line\nSecond line");
    const runStyle = {
      ...style,
      fontWeight: 525,
      fontName: { family: "Inter", style: "Italic" },
      lineHeight: { unit: "PERCENT", value: 150 },
      fills: [{ ...solid, opacity: 0.5 }],
    };
    const doc = (await text.exportAsync()).document;
    const layer = {
      ...text,
      exportAsync: async () => ({
        document: {
          ...doc,
          style: { ...doc.style, textAutoResize, textTruncation, maxLines },
        },
      }),
      getStyledTextSegments: () => [
        { ...text.getStyledTextSegments()[0], ...runStyle },
      ],
    };
    const nodes = await nodesToJSON(asSelection(layer), settings);
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(code.includes("width(120.dp)")).toBe(
      textAutoResize !== "WIDTH_AND_HEIGHT",
    );
    expect(code.includes("height(40.dp)")).toBe(textAutoResize === "NONE");
    expect(code.match(/maxLines = \d+/g) ?? []).toEqual(
      maxLines ? ["maxLines = 2"] : [],
    );
    expect(code.includes("TextOverflow.Ellipsis")).toBe(
      textTruncation === "ENDING",
    );
    expect(code).toContain("FontWeight(525)");
    expect(code).toContain("FontStyle.Italic");
    expect(code).toContain("lineHeight = 24.sp");
    expect(code).toContain("Color(0x80000000)");
  },
);

it("keeps paragraph-specific wrap and line heights and leaves mixed-font truncation to native layout", async () => {
  const text = "Small first paragraph\nBigger second paragraph";
  const source = caption(text);
  const { document } = await source.exportAsync();
  const firstEnd = text.indexOf("\n") + 1;
  const layer = {
    ...source,
    exportAsync: async () => ({
      document: {
        ...document,
        style: { ...document.style, textAutoResize: "NONE" },
      },
    }),
    getStyledTextSegments: () => [
      {
        ...style,
        characters: text.slice(0, firstEnd),
        start: 0,
        end: firstEnd,
        fontSize: 10,
        lineHeight: { unit: "PIXELS", value: 12 },
        textWrapStyle: "BALANCE",
      },
      {
        ...style,
        characters: text.slice(firstEnd),
        start: firstEnd,
        end: text.length,
        fontSize: 22,
        lineHeight: { unit: "PIXELS", value: 28 },
        textWrapStyle: "PRETTY",
      },
    ],
  };
  const nodes = await nodesToJSON(asSelection(layer), settings);
  const compose = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  expect(compose).toContain("LineBreak.Strategy.Balanced");
  expect(compose).toContain("LineHeightStyle.Alignment.Center");
  expect(compose).toContain("lineHeight = 12.sp");
  expect(compose).toContain("lineHeight = 28.sp");
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain("FigmaLineHeight(points: 12");
  expect(swift).toContain("FigmaLineHeight(points: 28");
  const flutter = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  expect(flutter).toContain("TextLeadingDistribution.even");
  const node = nodes[0];
  if (node.type !== "TEXT") throw new Error("Expected a text layer");
  const clipped = [{ ...node, textTruncation: "ENDING" as const, maxLines: 3 }];
  expect(
    await convertToCode(clipped, { ...settings, framework: "Compose" }),
  ).toContain("maxLines = 3");
  expect(
    await convertToCode(clipped, { ...settings, framework: "SwiftUI" }),
  ).toContain(".lineLimit(3)");
});

it.each([true, false])(
  "wraps long words inside a width-constrained Tailwind label (v4=%s)",
  async (useTailwind4) => {
    const nodes = await nodesToJSON(
      asSelection(caption("abcdefghijklmnopqrstuvwxyz")),
      settings,
    );
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "Tailwind",
      useTailwind4,
      customTailwindPrefix: "tw-",
    });
    expect(code).toContain(
      useTailwind4 ? "tw:wrap-break-word" : "tw-break-words",
    );
  },
);

it.each([
  [
    "HORIZONTAL",
    13,
    "AUTO",
    "FlowRow",
    "verticalArrangement = Arrangement.spacedBy(13.dp, Alignment.Bottom)",
    "Alignment.Bottom",
  ],
  [
    "VERTICAL",
    0,
    "AUTO",
    "FlowColumn",
    "horizontalArrangement = Arrangement.Absolute.Right",
    "AbsoluteAlignment.Right",
  ],
  [
    "VERTICAL",
    13,
    "SPACE_BETWEEN",
    "FlowColumn",
    "horizontalArrangement = Arrangement.Absolute.SpaceBetween",
    "AbsoluteAlignment.Right",
  ],
])(
  "wraps %s Compose items with run gap %s and %s alignment",
  async (
    layoutMode,
    counterAxisSpacing,
    counterAxisAlignContent,
    container,
    runArrangement,
    itemAlignment,
  ) => {
    const tile = {
      id: "tile",
      type: "RECTANGLE",
      name: "Tile",
      absoluteBoundingBox: box,
    };
    const children = [tile, { ...tile, id: "tile2" }];
    const row = liveLayer({
      id: "wrap",
      name: "Wrap",
      type: "FRAME",
      absoluteBoundingBox: box,
      layoutMode,
      layoutWrap: "WRAP",
      itemSpacing: 7,
      counterAxisSpacing,
      primaryAxisAlignItems: "CENTER",
      counterAxisAlignItems: "MAX",
      counterAxisAlignContent,
      children,
    });
    const nodes = await nodesToJSON(
      asSelection({ ...row, children: children.map(liveLayer) }),
      settings,
    );
    const compose = await convertToCode(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(compose).toContain(container + "(");
    expect(compose).toContain(runArrangement);
    expect(compose).toContain(
      layoutMode === "HORIZONTAL"
        ? "Arrangement.Absolute.spacedBy(7.dp, Alignment.CenterHorizontally)"
        : "Arrangement.spacedBy(7.dp, Alignment.CenterVertically)",
    );
    expect(compose.split(`align(${itemAlignment})`)).toHaveLength(3);
  },
);

it.each(["WRAP", "NO_WRAP"])(
  "aligns mixed-size Compose labels on their text baselines with %s",
  async (layoutWrap) => {
    const labels = [caption("Heading"), caption("detail")];
    const children = await Promise.all(
      labels.map(async (label, i) => ({
        ...(await label.exportAsync()).document,
        id: `text-${i}`,
        style: { ...style, fontSize: i ? 12 : 28 },
      })),
    );
    const frame = liveLayer({
      id: "baseline",
      name: "Labels",
      type: "FRAME",
      absoluteBoundingBox: box,
      layoutMode: "HORIZONTAL",
      counterAxisAlignItems: "BASELINE",
      layoutWrap,
      children,
    });
    const nodes = await nodesToJSON(
      asSelection({
        ...frame,
        children: children.map((child, i) => ({
          ...liveLayer(child),
          getStyledTextSegments: () =>
            labels[i]
              .getStyledTextSegments()
              .map((run) => ({ ...run, fontSize: child.style.fontSize })),
        })),
      }),
      settings,
    );
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(code.match(/alignByBaseline\(\)/g)).toHaveLength(2);
    expect(code).toContain("fontSize = 28.sp");
    expect(code).toContain("fontSize = 12.sp");
  },
);

it("retains padding when an empty Compose frame hugs its contents", async () => {
  const frame = liveLayer({
    id: "empty",
    name: "Empty",
    type: "FRAME",
    children: [],
    absoluteBoundingBox: box,
    layoutMode: "HORIZONTAL",
    layoutSizingHorizontal: "HUG",
    layoutSizingVertical: "HUG",
    paddingLeft: 6,
    paddingRight: 6,
    paddingTop: 8,
    paddingBottom: 8,
  });
  const nodes = await nodesToJSON(asSelection(frame), settings);
  expect(
    await convertToCode(nodes, { ...settings, framework: "Compose" }),
  ).toContain("padding(horizontal = 6.dp, vertical = 8.dp)");
});

it("keeps back and front overlays on their own sides of a hugging Compose column", async () => {
  const tile = {
    id: "back",
    type: "RECTANGLE",
    name: "Tile",
    layoutPositioning: "ABSOLUTE",
    absoluteBoundingBox: { ...box, x: 2 },
  };
  const children = [
    tile,
    {
      ...tile,
      id: "content",
      layoutPositioning: "AUTO",
      absoluteBoundingBox: { ...box, width: 24 },
    },
    { ...tile, id: "front", absoluteBoundingBox: { ...box, x: 28 } },
  ];
  const frame = liveLayer({
    id: "stack",
    name: "Stack",
    type: "FRAME",
    layoutMode: "VERTICAL",
    layoutSizingHorizontal: "HUG",
    layoutSizingVertical: "HUG",
    children,
    absoluteBoundingBox: box,
  });
  const nodes = await nodesToJSON(
    asSelection({ ...frame, children: children.map(liveLayer) }),
    settings,
  );
  const code = await convertToCode(nodes, {
    ...settings,
    framework: "Compose",
  });
  expect(code.match(/Modifier\.matchParentSize\(\)/g)).toHaveLength(2);
  expect(code).toMatch(
    /absoluteOffset\(x = -8\.dp[\s\S]*Column\([\s\S]*width\(24\.dp\)[\s\S]*absoluteOffset\(x = 18\.dp/,
  );
});

it.each([
  ["HORIZONTAL", "AUTO", "CENTER", "center"],
  ["VERTICAL", "FIXED", "MAX", "end"],
])(
  "wraps %s Flutter frames with %s sizing and %s cross alignment",
  async (
    layoutMode,
    primaryAxisSizingMode,
    counterAxisAlignItems,
    alignment,
  ) => {
    const child = {
      id: "tile",
      name: "Tile",
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, width: 28, height: 18 },
      layoutSizingVertical: "FILL",
      layoutSizingHorizontal: "FILL",
    };
    const frame = liveLayer({
      id: "frame",
      name: "Flow",
      type: "FRAME",
      absoluteBoundingBox: box,
      layoutMode,
      primaryAxisSizingMode,
      layoutWrap: "WRAP",
      itemSpacing: 6,
      counterAxisSpacing: null,
      counterAxisAlignItems,
      children: [child],
    });
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: [liveLayer(child)] }),
      settings,
    );
    const dart = await convertToCode(nodes, {
      ...settings,
      framework: "Flutter",
    });
    expect(dart).toContain("Wrap(");
    expect(dart.includes("direction: Axis.vertical")).toBe(
      layoutMode === "VERTICAL",
    );
    expect(dart).toContain(
      `crossAxisAlignment: WrapCrossAlignment.${alignment}`,
    );
    expect(dart).toContain("runSpacing: 6");
    expect(dart).toContain("width: 28");
    expect(dart).toContain("height: 18");
    expect(dart).not.toContain("double.infinity");
    expect(dart).not.toContain("Expanded(");
  },
);

it.each([
  [
    "HORIZONTAL",
    "WRAP",
    "CENTER",
    "SPACE_BETWEEN",
    "horizontal",
    "center",
    "between",
  ],
  ["VERTICAL", "WRAP", "MAX", "AUTO", "vertical", "end", "end"],
  [
    "HORIZONTAL",
    "NO_WRAP",
    "SPACE_AROUND",
    "AUTO",
    "horizontal",
    "around",
    "end",
  ],
  [
    "HORIZONTAL",
    "NO_WRAP",
    "SPACE_EVENLY",
    "AUTO",
    "horizontal",
    "evenly",
    "end",
  ],
])(
  "preserves %s %s %s distribution in SwiftUI",
  async (
    layoutMode,
    layoutWrap,
    primaryAxisAlignItems,
    counterAxisAlignContent,
    axis,
    distribution,
    runDistribution,
  ) => {
    const horizontal = layoutMode === "HORIZONTAL";
    const tile = {
      id: "tile",
      name: "Tile",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      layoutSizingHorizontal: horizontal ? "FILL" : "FIXED",
      layoutSizingVertical: horizontal ? "FIXED" : "FILL",
      minWidth: 20,
      minHeight: 20,
      maxWidth: 80,
      maxHeight: 80,
    };
    const children = [
      tile,
      { ...tile, id: "badge", layoutPositioning: "ABSOLUTE" },
    ];
    const frame = liveLayer({
      id: "wrap",
      name: "Wrap",
      type: "FRAME",
      absoluteBoundingBox: box,
      layoutMode,
      layoutWrap,
      itemSpacing: 7,
      counterAxisSpacing: 13,
      primaryAxisAlignItems,
      counterAxisAlignItems: "MAX",
      counterAxisAlignContent,
      children,
    });
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: children.map(liveLayer) }),
      settings,
    );
    for (const swiftUIGenerationMode of [
      "struct",
      "snippet",
      "preview",
    ] as const) {
      const code = await convertToCode(nodes, {
        ...settings,
        framework: "SwiftUI",
        swiftUIGenerationMode,
      });
      expect(code.match(/struct FigmaFlowLayout: Layout/g)).toHaveLength(1);
      expect(code).toContain("axis: ." + axis);
      expect(code).toContain("distribution: ." + distribution);
      expect(code).toContain("runDistribution: ." + runDistribution);
      expect(code).toContain("wraps: " + (layoutWrap === "WRAP"));
      expect(code).toContain("minimum: 20, maximum: 80");
      expect(code.match(/\.layoutValue\(/g)).toHaveLength(2);
      expect(code).toContain("FigmaFlowLayout.Origin.self");
      expect(code).not.toContain("Spacer(");
    }
  },
);

it.each([
  ["SPACE_AROUND", "FIXED", 4],
  ["SPACE_EVENLY", "FIXED", 3],
  ["SPACE_EVENLY", "HUG", 0],
] as const)(
  "uses native SwiftUI stack spacing for %s inside a %s frame",
  async (primaryAxisAlignItems, layoutSizingVertical, count) => {
    const tile = {
      id: "one",
      name: "Tile",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
    };
    const children = [tile, { ...tile, id: "two" }];
    const frame = liveLayer({
      id: "column",
      name: "Column",
      type: "FRAME",
      layoutMode: "VERTICAL",
      layoutSizingVertical,
      absoluteBoundingBox: box,
      children,
      primaryAxisAlignItems,
      itemSpacing: 9,
      counterAxisAlignItems: "BASELINE",
    });
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: children.map(liveLayer) }),
      settings,
    );
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
    });
    expect(swift).toContain("VStack(alignment: .leading, spacing: 0)");
    expect(swift.match(/Spacer\(minLength: 0\)/g) ?? []).toHaveLength(count);
    expect(swift).not.toContain("FigmaFlowLayout");
  },
);

it.each([
  ["HORIZONTAL", false],
  ["HORIZONTAL", true],
  ["VERTICAL", false],
  ["VERTICAL", true],
] as const)(
  "retains reading order and paints interleaved layers in a %s frame (reverse=%s)",
  async (layoutMode, itemReverseZIndex) => {
    const children = [0, 1, 2, 3].map((i) => ({
      id: String(i),
      name: "Tile" + i,
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, width: 20 + i },
      fills: [solid],
      layoutPositioning: i % 2 === 0 ? "AUTO" : "ABSOLUTE",
    }));
    const frame = liveLayer({
      id: "row",
      name: "Mixed",
      type: "FRAME",
      absoluteBoundingBox: box,
      layoutMode,
      itemReverseZIndex,
      itemSpacing: -6,
      children,
    });
    const nodes = await nodesToJSON(
      asSelection({ ...frame, children: children.map(liveLayer) }),
      settings,
    );
    const ranks = itemReverseZIndex ? [3, 2, 1, 0] : [0, 1, 2, 3];
    const html = await convertToCode(nodes, settings);
    const horizontal = layoutMode === "HORIZONTAL";
    expect(
      html.split(horizontal ? "margin-inline-start: -6px" : "margin-top: -6px"),
    ).toHaveLength(2);
    expect(html).toContain("isolation: isolate");
    expect(
      Array.from(html.matchAll(/z-index: (\d+)/g), (match) => Number(match[1])),
    ).toEqual(ranks);
    expect(
      Array.from(html.matchAll(/width: (2[0-3])px/g), (match) =>
        Number(match[1]),
      ),
    ).toEqual([20, 21, 22, 23]);
    const tailwind = await convertToCode(nodes, {
      ...settings,
      framework: "Tailwind",
    });
    expect(tailwind.split(horizontal ? "ms-[-6px]" : "mt-[-6px]")).toHaveLength(
      2,
    );
    expect(tailwind).toContain("isolate");
    expect(
      Array.from(tailwind.matchAll(/z-\[(\d+)\]/g), (match) =>
        Number(match[1]),
      ),
    ).toEqual(ranks);
    const compose = await convertToCode(nodes, {
      ...settings,
      framework: "Compose",
    });
    expect(
      Array.from(compose.matchAll(/\.zIndex\((\d+)f\)/g), (match) =>
        Number(match[1]),
      ),
    ).toEqual(itemReverseZIndex ? [3, 1] : []);
    const { code: dart, files } = await renderSelection(nodes, {
      ...settings,
      framework: "Flutter",
      flutterGenerationMode: "snippet",
    });
    expect(dart).toContain(
      itemReverseZIndex
        ? "order: const [3, 1, 2, 0]"
        : "order: const [0, 2, 1, 3]",
    );
    expect(dart).toContain("overlap: 6");
    expect(dart).not.toContain("class FigmaLayerStack");
    expect(files.map((file) => file.name)).toEqual(["figma_layer_stack.dart"]);
    expect(files[0].code).toContain("bool hitTestChildren");
    const swift = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
      swiftUIGenerationMode: "struct",
    });
    expect(
      Array.from(swift.matchAll(/\.frame\(width: (2[0-3]),/g), (match) =>
        Number(match[1]),
      ),
    ).toEqual([20, 21, 22, 23]);
    expect(
      swift.match(/layoutValue\(key: FigmaFlowLayout.Origin/g),
    ).toHaveLength(2);
    expect(
      Array.from(swift.matchAll(/\.zIndex\((\d+)\)/g), (match) =>
        Number(match[1]),
      ),
    ).toEqual(itemReverseZIndex ? ranks : []);
  },
);

it("allocates ordinary SwiftUI stack space to fill layers after its fixed siblings", async () => {
  const tile = {
    id: "tile",
    name: "Tile",
    type: "RECTANGLE",
    absoluteBoundingBox: box,
  };
  const children = [
    tile,
    { ...tile, id: "fill", layoutSizingHorizontal: "FILL", maxWidth: 35 },
  ];
  const frame = liveLayer({
    id: "row",
    name: "Row",
    type: "FRAME",
    absoluteBoundingBox: box,
    children,
    layoutMode: "HORIZONTAL",
    primaryAxisAlignItems: "MIN",
  });
  const nodes = await nodesToJSON(
    asSelection({ ...frame, children: children.map(liveLayer) }),
    settings,
  );
  const swift = await convertToCode(nodes, {
    ...settings,
    framework: "SwiftUI",
  });
  expect(swift).toContain("wraps: false");
  expect(swift).toContain("distribution: .start");
  expect(swift).toContain("minimum: 0, maximum: 35");
});

it("keeps hug-sized web grid items intrinsic with automatic alignment", async () => {
  const tile = {
    id: "tile",
    name: "Tile",
    type: "RECTANGLE",
    absoluteBoundingBox: { ...box, width: 24, height: 16 },
    fills: [solid],
  };
  const items = [
    {
      id: "hug",
      name: "Hug",
      type: "FRAME",
      absoluteBoundingBox: tile.absoluteBoundingBox,
      layoutMode: "HORIZONTAL",
      layoutSizingHorizontal: "HUG",
      layoutSizingVertical: "HUG",
      children: [tile],
    },
    {
      id: "fill",
      name: "Fill",
      type: "FRAME",
      absoluteBoundingBox: { ...box, x: box.x + 80, width: 40 },
      layoutMode: "HORIZONTAL",
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "FILL",
      children: [
        {
          ...tile,
          id: "fill-tile",
          absoluteBoundingBox: { ...tile.absoluteBoundingBox, x: box.x + 80 },
        },
      ],
    },
  ];
  const frame = {
    ...liveLayer({
      id: "grid",
      name: "Grid",
      type: "FRAME",
      layoutMode: "GRID",
      absoluteBoundingBox: box,
      children: items,
    }),
    gridColumnSizes: [
      { type: "FIXED", value: 80 },
      { type: "FLEX", value: 1 },
    ],
    gridRowSizes: [{ type: "FIXED", value: 40 }],
    gridRowGap: 0,
    gridColumnGap: 0,
    children: items.map((item, gridColumnAnchorIndex) => ({
      ...liveLayer(item),
      children: item.children.map(liveLayer),
      gridRowAnchorIndex: 0,
      gridColumnAnchorIndex,
      gridRowSpan: 1,
      gridColumnSpan: 1,
      gridChildHorizontalAlign: "AUTO",
      gridChildVerticalAlign: "AUTO",
    })),
  };
  const nodes = await nodesToJSON(asSelection(frame), settings);
  const html = await convertToCode(nodes, {
    ...settings,
    showLayerNames: true,
  });
  expect(html).toMatch(
    /data-layer="Hug"[^>]*justify-self: start; align-self: start/,
  );
  expect(html).toMatch(/data-layer="Fill"[^>]*width: 100%; height: 100%/);
  const tailwind = await convertToCode(nodes, {
    ...settings,
    framework: "Tailwind",
    tailwindGenerationMode: "html",
  });
  expect(tailwind).toContain("[justify-self:start] [align-self:start]");
  expect(tailwind).toMatch(/(?:w-full h-full|size-full)/);
});

it.each([false, true])(
  "draws overlapping Flutter and Compose grid layers in order (reverse=%s)",
  async (itemReverseZIndex) => {
    const children = [20, 30, 40, 50, 60].map((width, i) => ({
      id: String(i),
      name: "Layer" + i,
      type: "RECTANGLE",
      absoluteBoundingBox:
        i === 2
          ? { ...box, width, x: box.x + 7, y: box.y + 5 }
          : { ...box, width },
      layoutPositioning: i === 0 || i === 4 ? "ABSOLUTE" : "AUTO",
    }));
    const root = {
      ...liveLayer({
        id: "grid",
        name: "Grid",
        type: "FRAME",
        layoutMode: "GRID",
        paddingLeft: 4,
        paddingTop: 2,
        itemReverseZIndex,
        children,
        absoluteBoundingBox: box,
      }),
      gridColumnSizes: [{ type: "FLEX", value: 1 }],
      gridRowSizes: [{ type: "FIXED", value: 40 }],
      gridRowGap: 0,
      gridColumnGap: 0,
      children: children.map((child, index) =>
        index === 2
          ? liveLayer(child)
          : {
              ...liveLayer(child),
              gridRowAnchorIndex: 0,
              gridColumnAnchorIndex: 0,
              gridRowSpan: 1,
              gridColumnSpan: 1,
              gridChildHorizontalAlign: "MIN",
              gridChildVerticalAlign: "MIN",
            },
      ),
    };
    const dartOptions = { ...settings, framework: "Flutter" as const };
    const dart = await convertToCode(
      await nodesToJSON(asSelection(root), dartOptions),
      dartOptions,
    );
    expect(
      Array.from(dart.matchAll(/width: (20|30|40|50|60),/g), (m) =>
        Number(m[1]),
      ),
    ).toEqual(itemReverseZIndex ? [60, 50, 40, 30, 20] : [20, 30, 40, 50, 60]);
    expect(dart).toMatch(
      /Positioned\(\s*left: 3,\s*top: 3,\s*child: (?:Container|SizedBox)\(\s*width: 40,/,
    );
    const kotlinOptions = { ...settings, framework: "Compose" as const };
    const kotlin = await convertToCode(
      await nodesToJSON(asSelection(root), kotlinOptions),
      kotlinOptions,
    );
    expect(
      Array.from(kotlin.matchAll(/\.zIndex\((\d+)f\)/g), (m) => Number(m[1])),
    ).toEqual(itemReverseZIndex ? [4, 3, 2, 1, 0] : [0, 1, 2, 3, 4]);
  },
);

describe("Compose frame and shape rendering", () => {
  const options = {
    ...settings,
    framework: "Compose" as const,
    composeGenerationMode: "screen" as const,
  };
  const child = {
    id: "child",
    name: "Overflow",
    type: "RECTANGLE",
    absoluteBoundingBox: { ...box, x: box.x - 5 },
    fills: [solid],
  };
  it.each([
    [false, [4, 8, 12, 16]],
    [true, [4, 8, 12, 16]],
    [true, [0, 0, 0, 0]],
  ] as const)(
    "honors clip content %s for corners %j",
    async (clipsContent, rectangleCornerRadii) => {
      const frame = liveLayer({
        id: "frame",
        name: "Card",
        type: "FRAME",
        absoluteBoundingBox: box,
        layoutMode: "NONE",
        children: [child],
        fills: [solid],
        clipsContent,
        rectangleCornerRadii,
      });
      const code = await convertToCode(
        await nodesToJSON(
          asSelection({ ...frame, children: [liveLayer(child)] }),
          options,
        ),
        options,
      );
      const shape = rectangleCornerRadii[0]
        ? "AbsoluteRoundedCornerShape(4.dp, 8.dp, 12.dp, 16.dp)"
        : "RectangleShape";
      const shapeArg = rectangleCornerRadii[0] ? ", shape = " + shape : "";
      expect(code).toContain("background(Color(0xFF000000)" + shapeArg + ")");
      expect(code.includes(".clip(" + shape + ")")).toBe(clipsContent);
      expect(code).toContain("absoluteOffset(x = -5.dp, y = 0.dp)");
    },
  );

  it("uses the ellipse outline for the fill, stroke and both kinds of shadow", async () => {
    const shadow = {
      type: "DROP_SHADOW",
      visible: true,
      color: { r: 0.5, g: 0, b: 1, a: 0.5 },
      offset: { x: -6, y: 3 },
      spread: -2,
      radius: 9,
    };
    const ellipse = liveLayer({
      id: "ellipse",
      name: "Oval",
      type: "ELLIPSE",
      absoluteBoundingBox: box,
      fills: [solid],
      strokes: [solid],
      strokeWeight: 2,
      effects: [
        shadow,
        { ...shadow, type: "INNER_SHADOW" },
        { ...shadow, visible: false, radius: 99 },
      ],
    });
    const code = await convertToCode(
      await nodesToJSON(asSelection(ellipse), options),
      options,
    );
    const outline =
      "GenericShape { size, _ -> addOval(Rect(Offset.Zero, size)) }";
    expect(code).toContain(
      `.background(Color(0xFF000000), shape = ${outline})`,
    );
    expect(code).toContain(
      `.border(width = 2.dp, color = Color(0xFF000000), shape = ${outline})`,
    );
    expect(code).toContain(`.dropShadow(shape = ${outline},`);
    expect(code).toContain(`.innerShadow(shape = ${outline},`);
    expect(code).toContain(
      "radius = 9.dp, color = Color(0x808000FF), spread = -2.dp, offset = DpOffset(-6.dp, 3.dp)",
    );
    expect(code.indexOf(".dropShadow(")).toBeLessThan(
      code.indexOf(".background("),
    );
    expect(code.indexOf(".background(")).toBeLessThan(
      code.indexOf(".innerShadow("),
    );
    expect(code).not.toContain("99.dp");
  });

  it("lets a fixed root keep its size inside the full-screen Material surface", async () => {
    const code = await convertToCode(
      await nodesToJSON(asSelection(liveLayer(child)), options),
      options,
    );
    expect(code).toMatch(
      /Surface\([\s\S]*?\) \{\s*Box\(contentAlignment = AbsoluteAlignment.TopLeft\) \{\s*Overflow\(\)/,
    );
    expect(code).toMatch(/width\(120\.dp\)\s*\.height\(40\.dp\)/);
  });
});

it.each(["Flutter", "Compose"] as const)(
  "preserves the children of a freeform asset in %s",
  async (framework) => {
    const child = {
      id: "mark",
      name: "Accent",
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, x: box.x - 5, width: 27 },
      fills: [solid],
    };
    const frame = liveLayer({
      id: "logo",
      name: "Wordmark",
      type: "FRAME",
      absoluteBoundingBox: box,
      layoutMode: "NONE",
      clipsContent: false,
      isAsset: true,
      children: [child],
    });
    const options = { ...settings, framework };
    const code = await convertToCode(
      await nodesToJSON(
        asSelection({ ...frame, children: [liveLayer(child)] }),
        options,
      ),
      options,
    );
    expect(code).toContain(
      framework === "Flutter" ? "width: 27" : "width(27.dp)",
    );
    expect(code).toContain(
      framework === "Flutter"
        ? "clipBehavior: Clip.none"
        : "absoluteOffset(x = -5.dp, y = 0.dp)",
    );
    expect(code).not.toMatch(/FlutterLogo|Icons\.Default\.Home/);
  },
);

it("keeps fixed children wider than their Compose grid cell and positions badges from the frame edge", async () => {
  const tile = {
    id: "tile",
    name: "Tile",
    type: "RECTANGLE",
    absoluteBoundingBox: { ...box, width: 80, height: 30 },
  };
  const badge = {
    ...tile,
    id: "badge",
    name: "Badge",
    layoutPositioning: "ABSOLUTE",
    absoluteBoundingBox: { ...box, x: box.x + 7, y: box.y + 11 },
  };
  const root = {
    ...liveLayer({
      id: "grid",
      name: "Grid",
      type: "FRAME",
      absoluteBoundingBox: box,
      layoutMode: "GRID",
      paddingLeft: 30,
      paddingRight: 8,
      paddingTop: 10,
      paddingBottom: 2,
      children: [tile, badge],
    }),
    gridRowSizes: [{ type: "FIXED", value: 20 }],
    gridColumnSizes: [
      { type: "FIXED", value: 40 },
      { type: "FLEX", value: 0.004 },
    ],
    gridRowGap: 0,
    gridColumnGap: 0,
    children: [
      {
        ...liveLayer(tile),
        gridColumnAnchorIndex: 0,
        gridRowAnchorIndex: 0,
        gridColumnSpan: 1,
        gridRowSpan: 1,
        gridChildHorizontalAlign: "CENTER",
        gridChildVerticalAlign: "MAX",
      },
      liveLayer(badge),
    ],
  };
  const options = { ...settings, framework: "Compose" as const };
  const nodes = await nodesToJSON(asSelection(root), options);
  const code = await convertToCode(nodes, options);
  expect(
    await convertToCode(nodes, { ...settings, framework: "SwiftUI" }),
  ).toContain(".flex(0.004)");
  expect(
    await convertToCode(nodes, { ...settings, framework: "Flutter" }),
  ).toContain("0.004.fr");
  const dart = await convertToCode(nodes, {
    ...settings,
    framework: "Flutter",
  });
  expect(dart).toMatch(
    /OverflowBox\(\s*alignment: Alignment\(0, 1\),\s*maxWidth: double.infinity,\s*maxHeight: double.infinity/,
  );
  expect(code).toContain("minmax(0.dp, 0.004.fr)");
  expect(code).toContain(
    ".wrapContentSize(Alignment.BottomCenter, unbounded = true)",
  );
  expect(code).toContain(
    ".absolutePadding(left = 30.dp, right = 8.dp, top = 10.dp, bottom = 2.dp)",
  );
  expect(code).toContain(".matchParentSize()");
  expect(code).toContain(".absoluteOffset(x = -23.dp, y = 1.dp)");
});

it.each([
  ["INSIDE", null],
  ["CENTER", "-1.50"],
  ["OUTSIDE", "-3"],
] as const)(
  "preserves individual Flutter stroke widths with %s alignment",
  async (strokeAlign, expectedOffset) => {
    const layer = liveLayer({
      id: "stroke",
      name: "Stroke",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      strokes: [solid],
      strokeWeight: 3,
      strokeAlign,
      individualStrokeWeights: { top: 3, bottom: 1, left: 0, right: 0 },
      strokeTopWeight: 3,
      strokeBottomWeight: 1,
      strokeLeftWeight: 0,
      strokeRightWeight: 0,
    });
    const options = { ...settings, framework: "Flutter" as const };
    const code = await convertToCode(
      await nodesToJSON(asSelection(layer), options),
      options,
    );
    expect(code).toContain("border: Border(");
    expect(code).toMatch(/top: BorderSide\(\s*width: 3/);
    expect(code).toMatch(/bottom: BorderSide\(\s*width: 1/);
    expect(code).not.toMatch(/(?:right|left): BorderSide/);
    expect(
      code.match(/Positioned\(\s*left: 0,\s*top: ([\d.-]+)/)?.[1] ?? null,
    ).toBe(expectedOffset);
    expect(code.includes("IgnorePointer(")).toBe(expectedOffset !== null);
  },
);

it("retains a fixed zero Flutter dimension and omits zero-weight shape strokes", async () => {
  const layer = liveLayer({
    id: "empty",
    name: "Empty",
    type: "ELLIPSE",
    absoluteBoundingBox: { ...box, width: 0 },
    fills: [solid],
    strokes: [solid],
    strokeWeight: 0,
  });
  const options = { ...settings, framework: "Flutter" as const };
  const code = await convertToCode(
    await nodesToJSON(asSelection(layer), options),
    options,
  );
  expect(code).toContain("width: 0,");
  expect(code).toContain("shape: OvalBorder()");
});

it("keeps diamond axes, opacity and shape, and diagnoses singular handles", async () => {
  const render = async (
    cross: number,
    mode: "snippet" | "fullApp" = "snippet",
  ) => {
    const shape = liveLayer({
      id: "diamond",
      name: "Diamond",
      type: "RECTANGLE",
      cornerRadius: 8,
      absoluteBoundingBox: { ...box, width: 120, height: 80 },
      fills: [
        {
          type: "GRADIENT_DIAMOND",
          opacity: 0.5,
          gradientHandlePositions: [
            { x: 0.25, y: 0.5 },
            { x: 0.75, y: 0.5 },
            { x: 0.5, y: cross },
          ],
          gradientStops: [
            { position: 0, color: { r: 1, g: 0, b: 0, a: 0.5 } },
            { position: 0.6, color: { r: 0, g: 1, b: 0, a: 1 } },
            { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } },
          ],
        },
      ],
    });
    const nodes = await nodesToJSON(asSelection(shape), settings);
    return renderSelection(nodes, {
      ...settings,
      framework: "Flutter",
      flutterGenerationMode: mode,
    });
  };
  const snippet = await render(1);
  expect(snippet.diagnostics).toEqual([]);
  expect(snippet.files.map((f) => f.name)).toEqual([
    "figma_diamond_decoration.dart",
  ]);
  expect(snippet.code).toContain("cross: const Offset(0.25, 0.5)");
  expect(snippet.code).toContain("borderRadius: BorderRadius.circular(8)");
  expect(snippet.code).toContain("const Color(0x40FF0000)");
  expect(snippet.code).toContain("stops: [0, 0.6, 1]");
  const full = await render(1, "fullApp");
  expect(full.code).toContain(
    "class FigmaDiamondDecoration extends Decoration",
  );
  expect(full.files).toEqual([]);
  const invalid = await render(0.5);
  expect(invalid.diagnostics).toContain(
    "Diamond: Flutter omits the diamond gradient.",
  );
  expect(invalid.files).toEqual([]);
});
