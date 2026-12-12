import { expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { defaultPluginSettings as settings } from "types/src/defaultSettings";
import { nodesToJSON } from "./altNodes/jsonNodeConversion";
import { renderSelection } from "./common/retrieveUI/convertToCode";
import { generateProjectZip } from "./zipGenerator";

const characters = "Hi!\u2028Good\u2029Day";

async function renderCaption(framework) {
  const document = {
    id: "caption",
    name: "Web",
    type: "TEXT",
    characters,
    absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 60 },
    style: { textAlignVertical: "TOP", textAlignHorizontal: "LEFT" },
  };
  const nodes = await nodesToJSON(
    [
      {
        ...document,
        width: 120,
        height: 60,
        absoluteTransform: [
          [1, 0, 0],
          [0, 1, 0],
        ],
        exportAsync: async () => ({ document }),
        getStyledTextSegments: () => [
          {
            characters,
            start: 0,
            end: characters.length,
            fontName: { family: "Inter", style: "Regular" },
            fontSize: 16,
            fontWeight: 400,
            textCase: "ORIGINAL",
            textDecoration: "NONE",
            openTypeFeatures: {},
            lineHeight: { unit: "AUTO" },
            letterSpacing: { unit: "PIXELS", value: 0 },
            hyperlink: { type: "URL", value: "https://example.org" },
            fills: [],
          },
        ],
      },
    ],
    settings,
  );
  return renderSelection(nodes, {
    ...settings,
    framework,
    flutterGenerationMode: "fullApp",
    swiftUIGenerationMode: "struct",
    composeGenerationMode: "screen",
  });
}

it.each(["Flutter", "Compose", "SwiftUI"])(
  "preserves Unicode separators inside %s strings",
  async (framework) => {
    const { code } = await renderCaption(framework);
    expect(code).toContain(characters);
  },
);

it("keeps a Web layer distinct from the linked Flutter starter's transitive web dependency", async () => {
  const { code, project } = await renderCaption("Flutter");
  const archive = unzipSync(
    generateProjectZip(
      code,
      "Flutter",
      [],
      "flutter",
      "web",
      undefined,
      project,
    ),
  );
  const manifest = strFromU8(archive["pubspec.yaml"]);
  expect(manifest).toContain("name: app_web\n");
  expect(manifest).toContain("url_launcher:");
});
