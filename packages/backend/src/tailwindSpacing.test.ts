import { expect, it } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { convertToCode } from "./common/retrieveUI/convertToCode";
import {
  pxToBorderWidth,
  pxToLayoutSize,
  pxToLineHeight,
  pxToOutline,
} from "./tailwind/conversionTables";

const v4 = { ...defaultPluginSettings, framework: "Tailwind" } as const;
const legacy = { ...v4, useTailwind4: false };

it.each([true, false])(
  "uses exact v4 spacing even with rounding set to %s",
  (roundTailwindValues) => {
    const settings = { ...v4, roundTailwindValues };
    for (let width = 0; width <= 1024; width++) {
      expect(pxToLayoutSize(settings, width)).toBe(
        width === 1 ? "px" : String(width / 4),
      );
    }
    expect(pxToLineHeight(settings, 18)).toBe("4.5");
    expect(pxToLineHeight(settings, 45)).toBe("11.25");
  },
);

it("retains the legacy table, its lower tie and the original threshold", () => {
  expect(pxToLayoutSize(legacy, 208)).toBe("52");
  expect(pxToLayoutSize(legacy, 352)).toBe("80");
  expect(pxToLayoutSize(legacy, 451)).toBe("96");
  expect(pxToLayoutSize(legacy, 452)).toBe("[452px]");
  expect(pxToLayoutSize({ ...legacy, roundTailwindValues: false }, 352)).toBe(
    "[352px]",
  );
  expect(pxToLayoutSize({ ...legacy, thresholdPercent: 5 }, 352)).toBe(
    "[352px]",
  );
  expect(pxToLineHeight(legacy, 18)).toBe("4");
});

it("uses the configured root and reserves px for one CSS pixel", () => {
  const settings = { ...v4, baseFontSize: 14 };
  expect(pxToLayoutSize(settings, 1)).toBe("px");
  expect(pxToLayoutSize(settings, 0.875)).toBe("0.25");
  expect(pxToLayoutSize(settings, 7)).toBe("2");
  expect(pxToLayoutSize(settings, 308)).toBe("88");
  expect(pxToLayoutSize(settings, 11)).toBe("3.25");
  expect(pxToLayoutSize({ ...settings, roundTailwindValues: false }, 11)).toBe(
    "[11px]",
  );
  expect(pxToLineHeight(settings, 15.75)).toBe("4.5");
});

it("only snaps off-grid lengths within the requested relative error", () => {
  expect(pxToLayoutSize(v4, 0.5)).toBe("[0.50px]");
  expect(pxToLayoutSize(v4, 12.5)).toBe("3");
  expect(pxToLayoutSize({ ...v4, thresholdPercent: 4 }, 12.5)).toBe("3");
  expect(pxToLayoutSize({ ...v4, thresholdPercent: 3.99 }, 12.5)).toBe(
    "[12.50px]",
  );
  expect(pxToLayoutSize({ ...v4, thresholdPercent: 0 }, 352.1)).toBe(
    "[352.10px]",
  );
  expect(pxToLayoutSize({ ...v4, roundTailwindValues: false }, 451.5)).toBe(
    "[451.50px]",
  );
  expect(pxToLayoutSize(v4, 12.6)).toBe("3.25");
});

it("uses whole CSS pixels for v4 border and outline utilities", () => {
  const settings = { ...v4, baseFontSize: 14 };
  for (const convert of [pxToBorderWidth, pxToOutline]) {
    expect(convert(settings, 3)).toBe("3");
    expect(convert(settings, 9)).toBe("9");
    expect(convert({ ...settings, roundTailwindValues: false }, 3.5)).toBe(
      "[3.50px]",
    );
    expect(convert(legacy, 3)).toBe("[3px]");
  }
});

it("emits dynamic v4 dimensions, constraints and auto-layout spacing in the same selection", async () => {
  const child = {
    type: "RECTANGLE",
    id: "1:2",
    name: "Tile",
    fills: [{ type: "SOLID", color: { r: 1, g: 0, b: 0 } }],
    absoluteBoundingBox: { x: 13, y: 13, width: 117, height: 117 },
  };
  const frame = {
    type: "FRAME",
    id: "1:1",
    name: "Card",
    children: [child],
    layoutMode: "HORIZONTAL",
    absoluteBoundingBox: { x: 0, y: 0, width: 352, height: 451 },
    maxWidth: 512,
    minHeight: 333,
    paddingLeft: 13,
    paddingTop: 13,
    paddingRight: 13,
    paddingBottom: 13,
    itemSpacing: 17,
  };
  const live = {
    ...frame,
    width: 352,
    height: 451,
    absoluteTransform: [
      [1, 0, 0],
      [0, 1, 0],
    ],
    children: [
      {
        ...child,
        width: 117,
        height: 117,
        absoluteTransform: [
          [1, 0, 13],
          [0, 1, 13],
        ],
      },
    ],
    exportAsync: async () => ({ document: structuredClone(frame) }),
  };
  const nodes = await nodesToJSON([live as unknown as SceneNode], v4);
  const html = await convertToCode(nodes, {
    ...v4,
    customTailwindPrefix: "tw",
  });
  for (const token of [
    "w-88",
    "h-112.75",
    "max-w-128",
    "min-h-83.25",
    "p-3.25",
    "gap-4.25",
    "size-29.25",
  ]) {
    expect(html).toContain("tw:" + token);
  }
  const old = await convertToCode(nodes, legacy);
  expect(old).toContain("w-80");
  expect(old).toContain("h-96");
});

it("resolves rem spacing against the root and keeps px spacing independent", () => {
  const settings = { ...v4, tailwindSpacing: "0.5rem", baseFontSize: 14 };
  expect(pxToLayoutSize(settings, 14)).toBe("2");
  expect(pxToLayoutSize(settings, 1)).toBe("px");
  expect(pxToLineHeight(settings, 15.75)).toBe("2.25");
  expect(pxToLayoutSize({ ...settings, baseFontSize: 16 }, 352)).toBe("44");
  for (const baseFontSize of [14, 16, 20]) {
    const fixed = { ...settings, tailwindSpacing: "8px", baseFontSize };
    expect(pxToLayoutSize(fixed, 352)).toBe("44");
    expect(pxToLayoutSize(fixed, 14)).toBe("1.75");
    expect(pxToLineHeight(fixed, 18)).toBe("2.25");
    expect(pxToLayoutSize(fixed, 13)).toBe("1.5");
    expect(pxToLayoutSize({ ...fixed, roundTailwindValues: false }, 13)).toBe(
      "[13px]",
    );
    expect(pxToLayoutSize({ ...fixed, thresholdPercent: 5 }, 13)).toBe(
      "[13px]",
    );
    expect(pxToBorderWidth(fixed, 3)).toBe("3");
    expect(pxToOutline(fixed, 3)).toBe("3");
  }
  expect(pxToLayoutSize({ ...legacy, tailwindSpacing: "8px" }, 352)).toBe("80");
});

it("accepts fractional lengths and falls back to the default for invalid spacing", () => {
  expect(pxToLayoutSize({ ...v4, tailwindSpacing: " .375REM " }, 24)).toBe("4");
  expect(pxToLayoutSize({ ...v4, tailwindSpacing: "2.5px" }, 10)).toBe("4");
  for (const tailwindSpacing of [
    "",
    "0px",
    "-4px",
    "4",
    "1em",
    "5%",
    "var(--unit)",
    "0.5rem; color: red",
    "Infinitypx",
  ]) {
    expect(pxToLayoutSize({ ...v4, tailwindSpacing }, 352)).toBe("88");
  }
});
