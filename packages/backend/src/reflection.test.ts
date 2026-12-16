import { describe, expect, it } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { readRest } from "./altNodes/rest";
import { convertToCode } from "./common/retrieveUI/convertToCode";
import { webMaskClip } from "./common/webMasks";
import { nativeMask } from "./common/nativeMasks";
import { svgPathData } from "./common/shapeOutline";
import { previewBounds } from "./common/paintedOutsets";

const settings = {
  ...defaultPluginSettings,
  embedVectors: false,
  useColorVariables: false,
};
const path = "M 0 0 L 80 32 L 0 64 L 16 32 Z";
const arrow = {
  type: "VECTOR",
  id: "1:2",
  name: "Arrow",
  absoluteBoundingBox: { x: 24, y: 20, width: 80, height: 64 },
  size: { x: 80, y: 64 },
  relativeTransform: [
    [-1, 0, 104],
    [0, 1, 20],
  ],
  fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 1 }],
  fillGeometry: [{ path, windingRule: "NONZERO" }],
};
const frame = {
  id: "1:1",
  type: "FRAME",
  name: "Icon",
  layoutMode: "NONE",
  absoluteBoundingBox: { x: 0, y: 0, width: 128, height: 104 },
  children: [arrow],
};
const liveArrow = {
  ...arrow,
  width: 80,
  height: 64,
  absoluteTransform: arrow.relativeTransform,
  vectorPaths: [{ data: path, windingRule: "NONZERO" }],
  exportAsync: async () => ({ document: structuredClone(arrow) }),
};
const liveFrame = {
  ...frame,
  width: 128,
  height: 104,
  absoluteTransform: [
    [1, 0, 0],
    [0, 1, 0],
  ],
  children: [liveArrow],
  exportAsync: async () => ({ document: structuredClone(frame) }),
};

describe("reflected layers", () => {
  it.each(["plugin", "REST"])(
    "preserves the arrow's y-axis and parent-space origin from %s",
    async (source) => {
      const nodes =
        source === "plugin"
          ? await nodesToJSON([liveFrame as unknown as SceneNode], settings)
          : readRest(frame).nodes;
      const html = await convertToCode(nodes, {
        ...settings,
        framework: "HTML",
      });
      expect(html).toContain("left: 104px");
      expect(html).toContain("top: 20px");
      expect(html).toContain("matrix(-1, 0, 0, 1, 0, 0)");
      expect(
        await convertToCode(nodes, { ...settings, framework: "Tailwind" }),
      ).toContain("[transform:matrix(-1,0,0,1,0,0)]");
      const dart = await convertToCode(nodes, {
        ...settings,
        framework: "Flutter",
      });
      expect(dart).toContain(
        "Matrix4(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)",
      );
      expect(dart).toContain("left: 104");
      expect(dart).toContain("top: 20");
      expect(previewBounds(nodes[0])).toEqual({
        left: 0,
        top: 0,
        width: 128,
        height: 104,
      });
    },
  );
  it("keeps a directly selected arrow in its local box", async () => {
    const nodes = await nodesToJSON(
      [liveArrow as unknown as SceneNode],
      settings,
    );
    expect(
      await convertToCode(nodes, { ...settings, framework: "HTML" }),
    ).toContain("matrix(-1, 0, 0, 1, 80, 0)");
    expect(
      await convertToCode(nodes, { ...settings, framework: "Flutter" }),
    ).toContain("Matrix4(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 80, 0, 0, 1)");
    expect(previewBounds(nodes[0])).toEqual({
      left: 0,
      top: 0,
      width: 80,
      height: 64,
    });
  });
  it("projects reflected vector masks into the same parent coordinates", () => {
    const {
      nodes: [parent],
    } = readRest({
      ...frame,
      children: [{ ...arrow, isMask: true, maskType: "VECTOR" }],
    });
    if (!("children" in parent)) throw Error("Missing frame");
    const mask = parent.children[0];
    const projected = "M104 20 L24 52 L104 84 L88 52 Z";
    expect(webMaskClip(mask)?.clip).toContain(projected);
    expect(svgPathData(nativeMask(mask)?.outline.commands ?? [])).toBe(
      projected,
    );
  });
  it("keeps the reflection inside its auto layout slot", async () => {
    const { nodes } = readRest({ ...frame, layoutMode: "HORIZONTAL" });
    expect(
      await convertToCode(nodes, { ...settings, framework: "HTML" }),
    ).toContain("matrix(-1, 0, 0, 1, 80, 0)");
  });
  it("preserves a vertical reflection even at zero rotation", async () => {
    const { nodes } = readRest({
      ...arrow,
      relativeTransform: [
        [1, 0, 24],
        [0, -1, 84],
      ],
    });
    expect(
      await convertToCode(nodes, { ...settings, framework: "HTML" }),
    ).toContain("matrix(1, 0, 0, -1, 0, 64)");
  });
  it("does not apply a reflected parent's transform again to a rotated child", () => {
    const { nodes } = readRest({
      ...frame,
      size: { x: 128, y: 104 },
      relativeTransform: [
        [-1, 0, 128],
        [0, 1, 0],
      ],
      children: [
        {
          ...arrow,
          relativeTransform: [
            [0, -1, 96],
            [1, 0, 12],
          ],
          absoluteBoundingBox: { x: 32, y: 12, width: 64, height: 80 },
        },
      ],
    });
    const parent = nodes[0];
    if (!("children" in parent)) throw Error("Missing frame");
    expect(parent.reflected).toBe(true);
    expect(parent.children[0].reflected).toBeFalsy();
    expect(parent.children[0].rotation).toBeCloseTo(-90);
    expect(parent.children[0].x).toBeCloseTo(96);
    expect(parent.children[0].y).toBeCloseTo(12);
  });
});
