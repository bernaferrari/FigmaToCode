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

it.skipIf(
  process.platform !== "darwin" ||
    spawnSync("xcrun", ["--find", "swift"]).status !== 0,
)(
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
