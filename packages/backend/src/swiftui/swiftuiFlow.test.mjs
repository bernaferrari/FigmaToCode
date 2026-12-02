import { execFileSync, spawnSync } from "node:child_process";
import { expect, it } from "vitest";
import { defaultPluginSettings as settings } from "types/src/defaultSettings";
import { nodesToJSON } from "../altNodes/jsonNodeConversion";
import { convertToCode } from "../common/retrieveUI/convertToCode";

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

it.skipIf(!swiftAvailable)(
  "remeasures the exported SwiftUI view when its host width changes",
  async () => {
    const children = [30, 40, 35].map((width, index) => ({
      id: String(index),
      name: "Chip",
      type: "RECTANGLE",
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
`,
      encoding: "utf8",
      timeout: 60000,
    });
    expect(measured.trim().split(/\s+/)).toEqual(["76", "48", "20"]);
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
