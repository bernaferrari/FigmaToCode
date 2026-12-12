import { expect, it } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { renderSelection } from "./common/retrieveUI/convertToCode";

const solid = { type: "SOLID", color: { r: 0, g: 0, b: 0 } };
const arrow = "M0 0L12 -6L12 -2H88V-6L100 0L88 6V2H12V6Z";

async function line(framework: "HTML" | "Tailwind", properties: object) {
  const settings = { ...defaultPluginSettings, framework, embedVectors: false };
  const document = {
    type: "LINE",
    id: "1:2",
    name: "Rule",
    strokeWeight: 4,
    strokes: [solid],
    ...properties,
  };
  const live = {
    ...document,
    width: 100,
    height: 0,
    exportAsync: async () => ({ document }),
  };
  return renderSelection(
    await nodesToJSON([live as unknown as SceneNode], settings),
    settings,
  );
}

it.each(["HTML", "Tailwind"] as const)(
  "uses Figma's resolved line endings for %s",
  async (framework) => {
    const { code, diagnostics } = await line(framework, {
      strokeCap: "ARROW_LINES",
      strokeGeometry: [{ windingRule: "EVENODD", data: arrow }],
    });
    expect(code).toContain(`d="${arrow}"`);
    expect(code).toContain('viewBox="0 -2 100 4"');
    expect(code).toMatch(/fill(?:-r|R)ule="evenodd"/);
    expect(code).not.toContain("<line ");
    expect(diagnostics).toEqual([]);
    const fallback = await line(framework, { strokeCap: "ARROW_LINES" });
    expect(fallback.diagnostics).toContain(
      `Rule: ${framework} omits this line ending.`,
    );
  },
);

it.each(["HTML", "Tailwind"] as const)(
  "preserves linear gradient paint and dashes on %s lines",
  async (framework) => {
    const gradient = {
      type: "GRADIENT_LINEAR",
      opacity: 0.5,
      gradientHandlePositions: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
      ],
      gradientStops: [
        { position: 0, color: { r: 1, g: 0, b: 0, a: 1 } },
        { position: 1, color: { r: 0, g: 0, b: 1, a: 0.5 } },
      ],
    };
    const { code, diagnostics } = await line(framework, {
      strokeCap: "ROUND",
      dashPattern: [0, 8],
      strokes: [gradient],
    });
    expect(code).toContain("<linearGradient");
    expect(code).toContain("rgba(0, 0, 255, 0.25)");
    expect(code).toMatch(/stroke(?:-d|D)asharray="0 8"/);
    expect(code).toMatch(/stroke(?:-l|L)inecap="round"/);
    expect(diagnostics).toEqual([]);
  },
);
