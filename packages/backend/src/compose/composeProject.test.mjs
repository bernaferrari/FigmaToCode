import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "../altNodes/jsonNodeConversion";
import { convertToCode } from "../common/retrieveUI/convertToCode";
import {
  cappedOverlayFixture,
  maskFixture,
  overlayGridFixture,
} from "../exportFidelityFixtures.mjs";
import { generateProjectZip } from "../zipGenerator";

it.skipIf(process.env.FIGMA_COMPOSE_SMOKE !== "1")(
  "builds the Android ZIP and measures generated constraints and responsive grids",
  async () => {
    const child = {
      id: "child",
      name: "Child",
      type: "RECTANGLE",
      constraints: { horizontal: "STRETCH", vertical: "SCALE" },
      absoluteBoundingBox: { x: 10, y: 10, width: 60, height: 20 },
      fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }],
    };
    const panel = {
      id: "panel",
      name: "Panel",
      type: "FRAME",
      layoutMode: "NONE",
      layoutSizingHorizontal: "FILL",
      layoutSizingVertical: "FILL",
      absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 40 },
      children: [child],
    };
    function live(node) {
      const { x, y, width, height } = node.absoluteBoundingBox;
      return {
        ...node,
        width,
        height,
        absoluteTransform: [
          [1, 0, x],
          [0, 1, y],
        ],
        ...(node.children && { children: node.children.map(live) }),
        exportAsync: async () => ({ document: structuredClone(node) }),
      };
    }
    const settings = {
      ...defaultPluginSettings,
      framework: "Compose",
      composeGenerationMode: "screen",
    };
    const code = await convertToCode(
      await nodesToJSON([live(panel)], settings),
      settings,
    );
    const marker =
      /Spacer\(\s+modifier = Modifier\s+\.fillMaxWidth\(\)(\s+)\.fillMaxHeight\(\)/;
    expect(code).toMatch(marker);
    const compact = {
      ...panel,
      id: "compact",
      name: "Catalog @ 100",
      layoutMode: "GRID",
      layoutSizingVertical: "HUG",
      absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 29 },
      children: Array.from({ length: 3 }, (_, index) => ({
        ...child,
        id: `tile-${index}`,
        constraints: undefined,
        absoluteBoundingBox: { x: 0, y: 0, width: 10, height: 12 },
        ...(index === 1 && { type: "BOOLEAN_OPERATION", strokes: child.fills }),
        ...(index === 0 && {
          type: "TEXT",
          characters: "Caption",
          style: {
            textAlignVertical: "TOP",
            textAlignHorizontal: "LEFT",
          },
        }),
      })),
    };
    const grid = {
      ...live(compact),
      gridAutoTracks: "ROWS",
      gridItemsPositioning: "ROW_AUTO_FLOW",
      gridColumnSizes: [
        { type: "FLEX", value: 1 },
        { type: "FLEX", value: 1 },
      ],
      gridRowSizes: [{ type: "HUG" }, { type: "HUG" }],
      gridRowGap: 5,
      gridColumnGap: 5,
      children: compact.children.map((tile, index) => ({
        ...live(tile),
        ...(index === 1 && {
          fillGeometry: [
            {
              windingRule: "EVENODD",
              data: "M 0 0 L 10 0 L 10 12 L 0 12 Z M 2 2 L 8 2 L 8 10 L 2 10 Z",
            },
          ],
          strokeJoin: "BEVEL",
          strokeWeight: 1,
          strokeAlign: "CENTER",
        }),
        getStyledTextSegments: () => [
          {
            characters: "Caption",
            start: 0,
            end: 7,
            fills: [
              {
                type: "GRADIENT_LINEAR",
                opacity: 0.5,
                gradientTransform: [
                  [1, 0, 0],
                  [0, 1, 0],
                ],
                gradientStops: [
                  { position: 0, color: { r: 1, g: 0, b: 0, a: 0.5 } },
                  { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } },
                ],
              },
            ],
            fontName: {
              family: "Inter",
              style: "Regular",
              variationSettings: { wght: 550 },
            },
            fontSize: 10,
            fontWeight: 550,
            lineHeight: { unit: "PIXELS", value: 12 },
            letterSpacing: { unit: "PIXELS", value: 0 },
            listOptions: { type: "ORDERED" },
            indentation: 0,
            paragraphIndent: 2,
            textWrapStyle: "BALANCE",
            openTypeFeatures: {},
            textDecoration: "NONE",
            textCase: "ORIGINAL",
          },
        ],
        gridRowAnchorIndex: Math.floor(index / 2),
        gridColumnAnchorIndex: index % 2,
        gridRowSpan: 1,
        gridColumnSpan: 1,
        gridChildHorizontalAlign: "MIN",
        gridChildVerticalAlign: "MIN",
      })),
    };
    const wide = live({
      ...child,
      id: "wide",
      name: "Catalog @ 200",
      type: "FRAME",
      constraints: undefined,
      absoluteBoundingBox: { x: 0, y: 0, width: 200, height: 16 },
    });
    const responsive = await convertToCode(
      await nodesToJSON([grid, wide], settings),
      {
        ...settings,
        composeGenerationMode: "composable",
      },
    );
    expect(responsive).toContain(
      "brush = object : androidx.compose.ui.graphics.ShaderBrush()",
    );
    expect(responsive).toContain("Color(0x40FF0000)");
    const fidelity = await convertToCode(
      await nodesToJSON(
        [maskFixture(), overlayGridFixture(), cappedOverlayFixture()],
        settings,
      ),
      { ...settings, composeGenerationMode: "composable" },
    );
    expect(fidelity).toContain(
      ".clip(with(androidx.compose.ui.platform.LocalDensity.current)",
    );
    expect(fidelity).toContain("moveTo(30.dp.toPx(), 10.dp.toPx())");
    expect(fidelity).toContain("val gridConstraints = constraints");
    const badge =
      /Modifier\s+\.fillMaxWidth\(\)\s+\.height\(12\.dp\)(\s+)\.background\(Color\(0xFFFF0000\)\)/;
    expect(fidelity).toMatch(badge);
    const imports = [
      ...new Set(
        [responsive, fidelity].flatMap(
          (source) => source.match(/^\/\/ import .+$/gm) ?? [],
        ),
      ),
    ]
      .map((line) => line.slice(3))
      .join("\n");
    const testable =
      imports +
      "\n" +
      code
        .replace(marker, '$&$1.testTag("child")')
        .replace(
          "import androidx.compose.ui.Modifier",
          "import androidx.compose.ui.platform.testTag\nimport androidx.compose.ui.Modifier",
        ) +
      "\n\n" +
      responsive.replace(
        "BoxWithConstraints(modifier = Modifier.fillMaxWidth())",
        'BoxWithConstraints(modifier = Modifier.fillMaxWidth().testTag("catalog"))',
      ) +
      "\n\n" +
      fidelity
        .replace(badge, '$&$1.testTag("gridOverlay")')
        .replace(/\.frameRulers\(\)(?=\s*[,)]|\s*$)/, '$&.testTag("cappedRow")')
        .replace("Modifier.width(fillSizes[1].dp)", '$&.testTag("remaining")');
    const dir = mkdtempSync(join(tmpdir(), "figma-compose-test-"));
    try {
      writeFileSync(
        join(dir, "project.zip"),
        generateProjectZip(testable, "Compose", [], "compose"),
      );
      execFileSync("unzip", ["-q", "project.zip"], { cwd: dir });
      appendFileSync(join(dir, "build.gradle.kts"), testDependencies);
      const src = join(dir, "src", "test", "kotlin");
      mkdirSync(src, { recursive: true });
      writeFileSync(join(src, "FreeformTest.kt"), androidTest);
      execFileSync(
        "./gradlew",
        [
          "assembleDebug",
          "testDebugUnitTest",
          "--console=plain",
          "--stacktrace",
        ],
        { cwd: dir, stdio: "inherit", timeout: 400_000 },
      );
    } catch (error) {
      const report = join(
        dir,
        "build/test-results/testDebugUnitTest/TEST-local.figma.exported.FreeformTest.xml",
      );
      if (existsSync(report))
        console.error(
          readFileSync(report, "utf8")
            .match(/<failure[\s\S]*?<\/failure>/g)
            ?.join("\n"),
        );
      throw error;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  420_000,
);

const testDependencies = `
android { testOptions { unitTests.isIncludeAndroidResources = true } }
dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18")
    testImplementation("androidx.compose.ui:ui-test-junit4:1.12.1")
    debugImplementation("androidx.compose.ui:ui-test-manifest:1.12.1")
}
`;

const androidTest = `package local.figma.exported

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.DpRect
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class FreeformTest {
    @get:Rule val compose = createComposeRule()

    @Test fun measuresStretchAndScale() {
        val width = mutableStateOf(120.dp)
        val height = mutableStateOf(40.dp)
        compose.setContent { Box(Modifier.size(width.value, height.value)) { Panel() } }
        fun bounds() = compose.onNodeWithTag("child").getUnclippedBoundsInRoot()
        assertEquals(DpRect(10.dp, 10.dp, 70.dp, 30.dp), bounds())
        compose.runOnIdle { width.value = 240.dp; height.value = 80.dp }
        assertEquals(DpRect(10.dp, 20.dp, 190.dp, 60.dp), bounds())
    }

    @Test fun selectsBreakpointAndPlacesGridItemsInRows() {
        val width = mutableStateOf(100.dp)
        compose.setContent { Box(Modifier.width(width.value)) { Catalog() } }
        fun bounds() = compose.onNodeWithTag("catalog").getUnclippedBoundsInRoot()
        assertEquals(DpRect(0.dp, 0.dp, 100.dp, 29.dp), bounds())
        compose.onNodeWithText("1. Caption").fetchSemanticsNode()
        compose.runOnIdle { width.value = 200.dp }
        assertEquals(DpRect(0.dp, 0.dp, 200.dp, 16.dp), bounds())
    }

    @Test fun measuresOverlayAgainstFrameRatherThanFixedTracks() {
        val width = mutableStateOf(120.dp)
        val direction = mutableStateOf(LayoutDirection.Ltr)
        compose.setContent {
            Box(Modifier.width(width.value)) {
                CompositionLocalProvider(LocalLayoutDirection provides direction.value) { MaskedCard() }
            }
        }
        fun bounds() = compose.onNodeWithTag("gridOverlay").getUnclippedBoundsInRoot()
        fun remaining() = compose.onNodeWithTag("remaining").getUnclippedBoundsInRoot()
        assertEquals(30.dp, remaining().left)
        assertEquals(120.dp, remaining().right)
        val row = compose.onNodeWithTag("cappedRow").getUnclippedBoundsInRoot()
        assertEquals(10.dp, remaining().top - row.top)
        assertEquals(30.dp, bounds().left)
        assertEquals(36.dp, bounds().right - bounds().left)
        compose.runOnIdle { width.value = 180.dp }
        assertEquals(30.dp, remaining().left)
        assertEquals(180.dp, remaining().right)
        assertEquals(45.dp, bounds().left)
        assertEquals(54.dp, bounds().right - bounds().left)
        compose.runOnIdle { direction.value = LayoutDirection.Rtl }
        assertEquals(30.dp, remaining().left)
        assertEquals(180.dp, remaining().right)
    }
}
`;
