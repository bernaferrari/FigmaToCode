import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { unzipSync } from "fflate";
import { expect, it } from "vitest";
import { defaultPluginSettings as settings } from "types/src/defaultSettings";
import { nodesToJSON } from "../altNodes/jsonNodeConversion";
import {
  convertToCode,
  renderSelection,
} from "../common/retrieveUI/convertToCode";
import { maskFixture, overlayGridFixture } from "../exportFidelityFixtures.mjs";
import { generateProjectZip } from "../zipGenerator";

const box = { x: 0, y: 0, width: 115, height: 20 };
function liveLayer(doc) {
  return {
    ...doc,
    width: doc.absoluteBoundingBox.width,
    height: doc.absoluteBoundingBox.height,
    absoluteTransform: [
      [1, 0, 0],
      [0, 1, 0],
    ],
    exportAsync: async () => ({ document: structuredClone(doc) }),
  };
}

const swiftAvailable =
  process.platform === "darwin" &&
  spawnSync("xcrun", ["--find", "swift"]).status === 0;

const simulatorSDKAvailable =
  swiftAvailable &&
  spawnSync("xcrun", ["--sdk", "iphonesimulator", "--show-sdk-path"]).status ===
    0;

it.skipIf(!swiftAvailable)(
  "renders native paragraphs and applies a variable font axis through Core Text",
  async () => {
    const characters = "First\nSecond";
    const doc = {
      id: "notes",
      name: "Notes",
      type: "TEXT",
      characters,
      absoluteBoundingBox: box,
      style: {
        textAlignHorizontal: "LEFT",
        textAlignVertical: "TOP",
        textAutoResize: "HEIGHT",
      },
    };
    const format = {
      fills: [],
      fontName: {
        family: "Skia",
        style: "Regular",
        variationSettings: { wght: 1.4 },
      },
      fontSize: 14,
      fontWeight: 400,
      lineHeight: { unit: "PIXELS", value: 20 },
      letterSpacing: { unit: "PIXELS", value: 0 },
      listOptions: { type: "ORDERED" },
      indentation: 0,
      listSpacing: 7,
      openTypeFeatures: {},
      textDecoration: "NONE",
      textCase: "ORIGINAL",
    };
    const nodes = await nodesToJSON(
      [
        {
          ...liveLayer(doc),
          getStyledTextSegments: () => [
            { ...format, characters: "First\n", start: 0, end: 6 },
            { ...format, characters: "Second", start: 6, end: 12 },
          ],
        },
      ],
      settings,
    );
    const { code, textStyles } = await renderSelection(nodes, {
      ...settings,
      framework: "SwiftUI",
      swiftUIGenerationMode: "struct",
    });
    expect(textStyles).toContain("func figmaVariableFont(");
    expect(code).toContain('Text(verbatim: "2. ")');
    expect(code).toContain(".padding(.bottom, 7)");
    const measured = execFileSync("xcrun", ["swift", "-"], {
      input:
        code +
        `
import AppKit
_ = NSApplication.shared
let view = NSHostingView(rootView: Notes())
print(view.fittingSize.height > 30)
let font = figmaVariableFont("Skia", size: 14, axes: [0x77676874: 1.4])
let settings = font.flatMap { CTFontCopyVariation($0) as? [NSNumber: NSNumber] }
print(abs((settings?[0x77676874]?.doubleValue ?? 0) - 1.4) < 0.01)
print(figmaVariableFont("Missing Figma font", size: 14, axes: [0x77676874: 1.4]) == nil)
`,
      encoding: "utf8",
      timeout: 60000,
    });
    expect(measured.trim().split(/\s+/)).toEqual(["true", "true", "true"]);
  },
  65000,
);

it.skipIf(!swiftAvailable)(
  "switches exported breakpoint variants and adds rows to an automatic grid",
  async () => {
    const cells = [0, 1, 2].map((index) => ({
      id: `cell-${index}`,
      name: "Tile",
      type: "RECTANGLE",
      absoluteBoundingBox: { x: 0, y: 0, width: 24, height: 20 },
    }));
    const compact = {
      ...liveLayer({
        id: "compact",
        name: "Catalog @ 100",
        type: "FRAME",
        absoluteBoundingBox: { ...box, width: 100, height: 45 },
        layoutMode: "GRID",
        layoutSizingVertical: "HUG",
        children: cells,
      }),
      gridColumnSizes: [
        { type: "FLEX", value: 1 },
        { type: "FLEX", value: 1 },
      ],
      gridRowSizes: [{ type: "HUG" }, { type: "HUG" }],
      gridAutoTracks: "ROWS",
      gridItemsPositioning: "ROW_AUTO_FLOW",
      gridRowGap: 5,
      gridColumnGap: 5,
      children: cells.map((cell, index) => ({
        ...liveLayer(cell),
        gridRowAnchorIndex: Math.floor(index / 2),
        gridColumnAnchorIndex: index % 2,
        gridRowSpan: 1,
        gridColumnSpan: 1,
        gridChildHorizontalAlign: "MIN",
        gridChildVerticalAlign: "MIN",
      })),
    };
    const wide = liveLayer({
      id: "wide",
      name: "Catalog @ 240",
      type: "FRAME",
      absoluteBoundingBox: { ...box, width: 240, height: 30 },
    });
    const nodes = await nodesToJSON([wide, compact], settings);
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
      swiftUIGenerationMode: "struct",
    });
    const measured = execFileSync("xcrun", ["swift", "-"], {
      input:
        code +
        `
import AppKit
_ = NSApplication.shared
for width: CGFloat in [100, 239, 240, 400] {
  let view = Catalog().frame(width: width).fixedSize(horizontal: false, vertical: true)
  print(Int(NSHostingView(rootView: view).fittingSize.height))
}
private let more = FigmaGridLayout(columns: [.fixed(24), .fixed(24)], rows: [], columnGap: 5, rowGap: 5, cells: [], automatic: true) {
  ForEach(0..<5) { _ in Color.clear.frame(width: 24, height: 20) }
}
print(Int(NSHostingView(rootView: more).fittingSize.height))
`,
      encoding: "utf8",
      timeout: 60000,
    });
    expect(measured.trim().split(/\s+/)).toEqual([
      "45",
      "45",
      "30",
      "30",
      "70",
    ]);
  },
  65000,
);

it.skipIf(!simulatorSDKAvailable)(
  "builds an exported iOS starter with radial fills and angular strokes",
  async () => {
    const gradient = {
      gradientHandlePositions: [
        { x: 0.5, y: 0.5 },
        { x: 1, y: 0.5 },
        { x: 0.5, y: 1 },
      ],
      gradientStops: [
        { position: 0, color: { r: 1, g: 0, b: 0, a: 1 } },
        { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } },
      ],
    };
    const layer = liveLayer({
      id: "gradient",
      name: "Gradient",
      type: "RECTANGLE",
      absoluteBoundingBox: box,
      fills: [{ ...gradient, type: "GRADIENT_RADIAL" }],
      strokes: [{ ...gradient, type: "GRADIENT_ANGULAR" }],
      strokeWeight: 2,
      strokeAlign: "INSIDE",
    });
    const cutout = liveLayer({
      id: "cutout",
      name: "Cutout",
      type: "BOOLEAN_OPERATION",
      absoluteBoundingBox: box,
      fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }],
      strokes: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }],
      strokeWeight: 2,
      strokeJoin: "BEVEL",
      strokeAlign: "OUTSIDE",
      fillGeometry: [
        {
          windingRule: "EVENODD",
          data: "M 0 0 L 115 0 L 115 20 L 0 20 Z M 25 5 L 90 5 L 90 15 L 25 15 Z",
        },
      ],
    });
    const nodes = await nodesToJSON(
      [layer, cutout, maskFixture(), overlayGridFixture()],
      settings,
    );
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
      swiftUIGenerationMode: "preview",
    });
    expect(code).toContain("EllipticalGradient(");
    expect(code).toContain("AngularGradient(");
    expect(code).toContain("lineJoin: .bevel");
    expect(code).toContain(".blendMode(.destinationOut)");
    expect(code).toContain(".clipShape(");
    expect(code).toContain(".init(overlay: ");
    const directory = mkdtempSync(join(tmpdir(), "figma-ios-"));
    try {
      for (const [name, content] of Object.entries(
        unzipSync(
          generateProjectZip(code, "SwiftUI", [], "swiftui", "ios-starter"),
        ),
      )) {
        const path = join(directory, name);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content);
      }
      execFileSync(
        "xcodebuild",
        [
          "-quiet",
          "-project",
          "ios-starter/FigmaExport.xcodeproj",
          "-scheme",
          "FigmaExport",
          "-destination",
          "generic/platform=iOS Simulator",
          "-derivedDataPath",
          "build",
          "CODE_SIGNING_ALLOWED=NO",
          "build",
        ],
        { cwd: directory, timeout: 180000, stdio: "pipe" },
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
  185000,
);

it.skipIf(!swiftAvailable)(
  "remeasures the exported SwiftUI view when its host width changes",
  async () => {
    const children = [30, 40, 35].map((width, index) => ({
      id: String(index),
      name: "Chip",
      type: "RECTANGLE",
      fills: [{ type: "SOLID", color: { r: index === 0 ? 1 : 0, g: 0, b: 0 } }],
      absoluteBoundingBox: { ...box, width, height: 20 },
    }));
    const frame = liveLayer({
      id: "chips",
      name: "Chips",
      type: "FRAME",
      absoluteBoundingBox: box,
      children,
      layoutMode: "HORIZONTAL",
      layoutWrap: "WRAP",
      layoutSizingHorizontal: "HUG",
      layoutSizingVertical: "HUG",
      itemSpacing: 5,
      counterAxisSpacing: 8,
    });
    const nodes = await nodesToJSON(
      [{ ...frame, children: children.map(liveLayer) }],
      settings,
    );
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
      swiftUIGenerationMode: "struct",
    });
    const measured = execFileSync("xcrun", ["swift", "-"], {
      input:
        code +
        `
import AppKit
_ = NSApplication.shared
for width: CGFloat in [60, 100, 115] {
  let view = Chips().frame(width: width).fixedSize(horizontal: false, vertical: true)
  print(Int(NSHostingView(rootView: view).fittingSize.height))
}
MainActor.assumeIsolated {
  for direction: LayoutDirection in [.leftToRight, .rightToLeft] {
    let view = Chips().frame(width: 115).environment(\\.layoutDirection, direction)
    let image = NSBitmapImageRep(cgImage: ImageRenderer(content: view).cgImage!)
    let pixel = image.colorAt(x: 10, y: 10)!.usingColorSpace(.sRGB)!
    print(pixel.redComponent > 0.9)
  }
}
`,
      encoding: "utf8",
      timeout: 60000,
    });
    expect(measured.trim().split(/\s+/)).toEqual([
      "76",
      "48",
      "20",
      "true",
      "true",
    ]);
  },
  65000,
);

it.skipIf(!swiftAvailable)(
  "constructs and insets each exported SwiftUI corner independently",
  async () => {
    const node = liveLayer({
      id: "panel",
      name: "Asymmetric Panel",
      type: "RECTANGLE",
      absoluteBoundingBox: { ...box, width: 120, height: 40 },
      rectangleCornerRadii: [18, 0, 4, 10],
      fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 1 }],
    });
    const nodes = await nodesToJSON([node], settings);
    const code = await convertToCode(nodes, {
      ...settings,
      framework: "SwiftUI",
      swiftUIGenerationMode: "struct",
    });
    const result = execFileSync("xcrun", ["swift", "-"], {
      input:
        code +
        `
let bounds = CGRect(x: 0, y: 0, width: 120, height: 40)
private let shape = FigmaRoundedRectangle(topLeft: 18, topRight: 0, bottomRight: 4, bottomLeft: 10)
let path = shape.path(in: bounds)
print(path.contains(CGPoint(x: 1, y: 1)))
print(path.contains(CGPoint(x: 119, y: 1)))
print(path.contains(CGPoint(x: 119.75, y: 39.75)))
print(path.contains(CGPoint(x: 1, y: 39)))
print(path.contains(CGPoint(x: 60, y: 20)))
print(shape.inset(by: 2).path(in: bounds).boundingRect == bounds.insetBy(dx: 2, dy: 2))
print(shape.inset(by: -2).path(in: bounds).boundingRect == bounds.insetBy(dx: -2, dy: -2))
print(shape.inset(by: 21).path(in: bounds).isEmpty)
let small = CGRect(x: 0, y: 0, width: 25, height: 16)
private let largeCorners = FigmaRoundedRectangle(topLeft: 80, topRight: 80, bottomRight: 4, bottomLeft: 10)
print(largeCorners.path(in: small).contains(CGPoint(x: 12, y: 8)))
`,
      encoding: "utf8",
      timeout: 60000,
    });
    expect(result.trim().split(/\s+/)).toEqual([
      "false",
      "true",
      "false",
      "false",
      "true",
      "true",
      "true",
      "true",
      "true",
    ]);
  },
  65000,
);
