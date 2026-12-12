import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { unzipSync } from "fflate";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "../altNodes/jsonNodeConversion";
import {
  convertToCode,
  renderSelection,
} from "../common/retrieveUI/convertToCode";
import {
  cappedOverlayFixture,
  maskFixture,
  overlayGridFixture,
} from "../exportFidelityFixtures.mjs";
import { generateProjectZip } from "../zipGenerator";

const settings = {
  ...defaultPluginSettings,
  framework: "Flutter",
  flutterGenerationMode: "snippet",
};

function liveLayer(doc) {
  const { x, y, width, height } = doc.absoluteBoundingBox;
  return {
    ...doc,
    width,
    height,
    absoluteTransform: [
      [1, 0, x],
      [0, 1, y],
    ],
    exportAsync: async () => ({ document: structuredClone(doc) }),
    ...(doc.children && { children: doc.children.map(liveLayer) }),
  };
}

function frame(reverse) {
  const children = [0, 1, 2].map((index) => ({
    type: "RECTANGLE",
    id: `${Number(reverse)}:${index + 1}`,
    name: "Tile " + index,
    layoutPositioning: index === 1 ? "ABSOLUTE" : "AUTO",
    layoutSizingHorizontal: index === 2 ? "FILL" : "FIXED",
    layoutSizingVertical: index === 1 ? "FILL" : "FIXED",
    absoluteBoundingBox: {
      x: index === 1 ? 15 : 0,
      y: 0,
      width: 40,
      height: 20,
    },
    fills: [
      {
        type: "SOLID",
        color: { r: +(index === 0), g: +(index === 1), b: +(index === 2) },
        opacity: 1,
      },
    ],
  }));
  return liveLayer({
    type: "FRAME",
    id: `${Number(reverse)}:0`,
    name: "Badges",
    layoutMode: "HORIZONTAL",
    itemSpacing: -10,
    itemReverseZIndex: reverse,
    paddingTop: 4,
    absoluteBoundingBox: { x: 0, y: 0, width: 160, height: 30 },
    children,
  });
}

it.skipIf(spawnSync("flutter", ["--version"]).error?.code === "ENOENT")(
  "runs the exported Flutter app, widget, and overlapping snippets with Material UI",
  async () => {
    const cwd = mkdtempSync(join(tmpdir(), "figma-flutter-test-"));
    try {
      const nodes = await nodesToJSON([frame(false)], settings);
      const app = await convertToCode(nodes, {
        ...settings,
        flutterGenerationMode: "fullApp",
      });
      const tiles = [0, 1, 2].map((index) => ({
        id: `tile-${index}`,
        name: "Tile",
        type: "RECTANGLE",
        absoluteBoundingBox: { x: 0, y: 0, width: 20, height: 20 },
      }));
      const faces = [
        {
          characters: "OK",
          start: 0,
          end: 2,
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
            style: "Oblique",
            variationSettings: { wght: 550 },
          },
          fontSize: 14,
          fontWeight: 550,
          lineHeight: { unit: "PIXELS", value: 20 },
          letterSpacing: { unit: "PIXELS", value: 0 },
          listOptions: { type: "NONE" },
          indentation: 0,
          openTypeFeatures: {},
          textDecoration: "NONE",
          textCase: "ORIGINAL",
        },
      ];
      const caption = {
        ...tiles[0],
        type: "TEXT",
        characters: "OK",
        absoluteBoundingBox: { ...tiles[0].absoluteBoundingBox, width: 36 },
        style: {
          textAlignHorizontal: "LEFT",
          textAlignVertical: "TOP",
          textAutoResize: "HEIGHT",
        },
      };
      const narrow = liveLayer({
        id: "catalog-120",
        name: "Catalog @ 120",
        type: "FRAME",
        absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 45 },
        children: [caption, ...tiles.slice(1)],
        layoutMode: "GRID",
        layoutSizingVertical: "HUG",
      });
      const autoGrid = {
        ...narrow,
        gridAutoTracks: "ROWS",
        gridItemsPositioning: "ROW_AUTO_FLOW",
        gridColumnSizes: [
          { type: "FLEX", value: 1 },
          { type: "FLEX", value: 1 },
        ],
        gridRowSizes: [{ type: "HUG" }, { type: "HUG" }],
        gridRowGap: 5,
        gridColumnGap: 5,
        children: narrow.children.map((child, index) => ({
          ...child,
          getStyledTextSegments: () => faces,
          gridRowAnchorIndex: Math.floor(index / 2),
          gridColumnAnchorIndex: index % 2,
          gridRowSpan: 1,
          gridColumnSpan: 1,
          gridChildHorizontalAlign: "MIN",
          gridChildVerticalAlign: "MIN",
        })),
      };
      const wide = liveLayer({
        id: "catalog-240",
        name: "Catalog @ 240",
        type: "FRAME",
        absoluteBoundingBox: { x: 0, y: 0, width: 240, height: 24 },
      });
      const variants = await nodesToJSON([autoGrid, wide], settings);
      const { code: catalog, diagnostics } = await renderSelection(variants, {
        ...settings,
        flutterGenerationMode: "stateless",
      });
      expect(diagnostics).toContain(
        "Tile: Flutter uses the first gradient stop as the text color.",
      );
      expect(catalog).toContain("FontStyle.italic");
      expect(catalog).toContain("Color(0x40FF0000)");
      const project = unzipSync(
        generateProjectZip(catalog, "Flutter", [], "flutter", "layers"),
      );
      mkdirSync(join(cwd, "lib"));
      mkdirSync(join(cwd, "test"));
      writeFileSync(join(cwd, "pubspec.yaml"), project["pubspec.yaml"]);
      writeFileSync(join(cwd, "lib", "main.dart"), app);
      writeFileSync(join(cwd, "lib", "catalog.dart"), project["lib/main.dart"]);
      const widget = await convertToCode(nodes, {
        ...settings,
        flutterGenerationMode: "stateless",
      });
      writeFileSync(join(cwd, "lib", "widget.dart"), widget);
      const views = [];
      const notes = liveLayer({
        ...caption,
        id: "notes",
        name: "Notes",
        characters: "First\nSecond",
        absoluteBoundingBox: { x: 0, y: 0, width: 180, height: 47 },
      });
      const paragraphs = await nodesToJSON(
        [
          {
            ...notes,
            getStyledTextSegments: () => [
              {
                ...faces[0],
                characters: "First\n",
                start: 0,
                end: 6,
                listOptions: { type: "ORDERED" },
                listSpacing: 7,
              },
              {
                ...faces[0],
                characters: "Second",
                start: 6,
                end: 12,
                listOptions: { type: "ORDERED" },
              },
            ],
          },
        ],
        settings,
      );
      views.push(
        `Widget checklist() => ${await convertToCode(paragraphs, settings)};`,
      );
      const [checklist] = paragraphs;
      if (checklist.type !== "TEXT") throw new Error("Expected checklist text");
      views.push(
        `Widget truncatedChecklist() => ${await convertToCode(
          [{ ...checklist, textTruncation: "ENDING", maxLines: 1 }],
          settings,
        )};`,
      );
      views.push(
        `Widget indentedChecklist() => ${await convertToCode(
          [
            {
              ...checklist,
              textTruncation: "ENDING",
              maxLines: 1,
              styledTextSegments: checklist.styledTextSegments.map((run) => ({
                ...run,
                paragraphIndent: 6,
              })),
            },
          ],
          settings,
        )};`,
      );
      for (const reverse of [false, true]) {
        const nodes = await nodesToJSON([frame(reverse)], settings);
        const { files, code } = await renderSelection(nodes, settings);
        expect(files.map((file) => file.name)).toEqual([
          "figma_layer_stack.dart",
        ]);
        for (const file of files)
          writeFileSync(join(cwd, "lib", file.name), file.code);
        views.push(`Widget view${Number(reverse)}() => ${code};`);
      }
      const multiSelection = await nodesToJSON(
        [frame(false), frame(true)],
        settings,
      );
      const { code: multiSnippet } = await renderSelection(
        multiSelection,
        settings,
      );
      expect(multiSnippet).toMatch(/^Column\(/m);
      views.push(`Widget multiView() => ${multiSnippet};`);
      const { document: fixtures } = await frame(false).exportAsync();
      const [red, , blue] = fixtures.children;
      const absolute = await nodesToJSON(
        [
          liveLayer({
            ...fixtures,
            name: "Responsive overlays",
            layoutMode: "NONE",
            layoutSizingHorizontal: "FILL",
            children: [
              {
                ...red,
                constraints: { horizontal: "CENTER", vertical: "MIN" },
                absoluteBoundingBox: { ...red.absoluteBoundingBox, x: 60 },
              },
              {
                ...blue,
                layoutSizingHorizontal: "FIXED",
                constraints: { horizontal: "SCALE", vertical: "MIN" },
                absoluteBoundingBox: { ...blue.absoluteBoundingBox, x: 40 },
              },
            ],
          }),
        ],
        settings,
      );
      views.push(
        `Widget responsiveOverlays() => ${await convertToCode(absolute, settings)};`,
      );
      const layered = await nodesToJSON(
        [
          liveLayer({
            ...fixtures,
            layoutSizingHorizontal: "FILL",
            children: fixtures.children.map((child) =>
              child.layoutPositioning === "ABSOLUTE"
                ? {
                    ...child,
                    constraints: { horizontal: "CENTER", vertical: "MAX" },
                  }
                : child,
            ),
          }),
        ],
        settings,
      );
      views.push(
        `Widget layeredOverlays() => ${(await renderSelection(layered, settings)).code};`,
      );
      const dotted = await nodesToJSON(
        [
          liveLayer({
            id: "dotted",
            name: "Dotted rule",
            type: "LINE",
            absoluteBoundingBox: { x: 0, y: 0, width: 20, height: 0 },
            strokeCap: "ROUND",
            strokeWeight: 4,
            dashPattern: [0, 8],
            strokes: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }],
          }),
        ],
        settings,
      );
      const line = await renderSelection(dotted, settings);
      const [painter] = line.files;
      expect(painter.name).toBe("figma_line_painter.dart");
      writeFileSync(join(cwd, "lib", painter.name), painter.code);
      views.push(`Widget dottedRule() => ${line.code};`);
      const cutout = await nodesToJSON(
        [
          liveLayer({
            id: "cutout",
            name: "Cutout",
            type: "BOOLEAN_OPERATION",
            absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 40 },
            fills: red.fills,
            strokes: red.fills,
            strokeAlign: "CENTER",
            strokeWeight: 4,
            strokeJoin: "BEVEL",
            fillGeometry: [
              {
                windingRule: "EVENODD",
                data: "M 0 0 L 100 0 L 100 40 L 0 40 Z M 30 10 L 70 10 L 70 30 L 30 30 Z",
              },
            ],
          }),
        ],
        settings,
      );
      const cutoutExport = await renderSelection(cutout, settings);
      for (const file of cutoutExport.files)
        writeFileSync(join(cwd, "lib", file.name), file.code);
      views.push(`Widget cutout() => ${cutoutExport.code};`);
      const dashed = await nodesToJSON(
        [
          liveLayer({
            id: "dashed-outline",
            name: "Dashed outline",
            type: "VECTOR",
            absoluteBoundingBox: { x: 0, y: 0, width: 20, height: 10 },
            strokeWeight: 4,
            dashPattern: [4, 6],
            strokes: red.fills,
            vectorPaths: [{ windingRule: "NONE", data: "M 0 5 L 20 5" }],
          }),
        ],
        settings,
      );
      views.push(
        `Widget dashedOutline() => ${(await renderSelection(dashed, settings)).code};`,
      );
      const masked = await renderSelection(
        await nodesToJSON([maskFixture()], settings),
        settings,
      );
      expect(masked.diagnostics).toEqual([]);
      for (const file of masked.files)
        writeFileSync(join(cwd, "lib", file.name), file.code);
      views.push(`Widget maskedCard() => ${masked.code};`);
      const capped = await renderSelection(
        await nodesToJSON([cappedOverlayFixture()], settings),
        settings,
      );
      expect(capped.diagnostics).toContain(
        "Omitted: Flutter cannot export this widget layer.",
      );
      for (const file of capped.files)
        writeFileSync(join(cwd, "lib", file.name), file.code);
      views.push(`Widget cappedRow() => ${capped.code};`);
      const gridOverlay = await renderSelection(
        await nodesToJSON([overlayGridFixture()], settings),
        settings,
      );
      expect(gridOverlay.diagnostics).toEqual([]);
      views.push(`Widget badgedGrid() => ${gridOverlay.code};`);
      writeFileSync(
        join(cwd, "test", "layers_test.dart"),
        `import 'package:material_ui/material_ui.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:layers/figma_layer_stack.dart';
import 'package:layers/figma_fill_sizes.dart';
import 'package:layers/figma_line_painter.dart';
import 'package:layers/figma_outline_border.dart';
import 'package:layers/main.dart' as app;
import 'package:layers/widget.dart' as widget;
import 'package:layers/catalog.dart';
import 'package:flutter_layout_grid/flutter_layout_grid.dart';
${views.join("\n")}
void main() {
  testWidgets('boolean geometry keeps its hole and stroke join', (tester) async {
    await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
      child: Align(alignment: Alignment.topLeft, child: cutout())));
    final decorated = tester.widget<DecoratedBox>(find.byWidgetPredicate((widget) =>
      widget is DecoratedBox && widget.decoration is ShapeDecoration));
    final shape = (decorated.decoration as ShapeDecoration).shape as FigmaOutlineBorder;
    final path = shape.getOuterPath(const Rect.fromLTWH(0, 0, 100, 40));
    expect(path.contains(const Offset(5, 5)), isTrue);
    expect(path.contains(const Offset(50, 20)), isFalse);
    expect(shape.join, StrokeJoin.bevel);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a native mask clips a cutout and applies group alpha', (tester) async {
    await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
      child: Align(alignment: Alignment.topLeft, child: maskedCard())));
    final clips = tester.widgetList<ClipPath>(find.byType(ClipPath));
    final clipper = clips.map((widget) => widget.clipper).whereType<ShapeBorderClipper>().single;
    final opacity = tester.widgetList<Opacity>(find.byType(Opacity)).single;
    final path = clipper.getClip(const Size(100, 40));
    expect(path.contains(const Offset(5, 5)), isTrue);
    expect(path.contains(const Offset(50, 20)), isFalse);
    expect(opacity.opacity, 0.5);
    expect(tester.takeException(), isNull);
  });

  testWidgets('interleaved grid overlays size against the padded frame, not fixed tracks', (tester) async {
    for (final width in [120.0, 180.0]) {
      await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
        child: Align(alignment: Alignment.topLeft, child: SizedBox(width: width, child: badgedGrid()))));
      final bounds = tester.getRect(find.byWidgetPredicate((widget) =>
        widget is DecoratedBox && widget.decoration is BoxDecoration &&
        (widget.decoration as BoxDecoration).color == const Color(0xffff0000)));
      expect(bounds.left, closeTo(width / 4, 0.001));
      expect(bounds.width, closeTo(width * 0.3, 0.001));
      expect(bounds.top, 13.0);
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('an editable vector paints separate dashes', (tester) async {
    await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
      child: Align(alignment: Alignment.topLeft, child: dashedOutline())));
    final decorated = tester.widget<DecoratedBox>(find.byWidgetPredicate((widget) =>
      widget is DecoratedBox && widget.decoration is ShapeDecoration));
    final shape = (decorated.decoration as ShapeDecoration).shape as FigmaOutlineBorder;
    final canvas = TestRecordingCanvas();
    shape.paint(canvas, const Rect.fromLTWH(0, 0, 20, 10));
    final bounds = canvas.invocations.map((record) => record.invocation)
      .where((call) => call.memberName == #drawPath)
      .map((call) => (call.positionalArguments.first as Path).getBounds());
    expect(bounds.map((rect) => rect.left), [0, 10]);
    expect(bounds.map((rect) => rect.right), [4, 14]);
  });

  testWidgets('ordered paragraphs retain their spacing and numbering', (tester) async {
    await tester.pumpWidget(Directionality(textDirection: TextDirection.rtl,
      child: Align(alignment: Alignment.topLeft, child: checklist())));
    final first = find.text('1. First');
    final second = find.text('2. Second');
    expect(first, findsOneWidget);
    expect(second, findsOneWidget);
    expect(tester.getTopLeft(second).dy - tester.getBottomLeft(first).dy, 7);
    expect(tester.getTopLeft(second).dx, tester.getTopLeft(first).dx);
  });

  testWidgets('truncated checklists retain their markers in one text widget', (tester) async {
    await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
      child: Align(alignment: Alignment.topLeft, child: truncatedChecklist())));
    final text = tester.widget<Text>(find.text('1. First\\n2. Second'));
    expect(text.maxLines, 1);
    expect(text.overflow, TextOverflow.ellipsis);
  });

  testWidgets('truncated paragraphs retain first-line indentation', (tester) async {
    await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
      child: Align(alignment: Alignment.topLeft, child: indentedChecklist())));
    final text = tester.widget<Text>(find.byType(Text));
    expect(text.maxLines, 1);
    expect(text.overflow, TextOverflow.ellipsis);
    final spans = (text.textSpan as TextSpan).children!;
    expect(spans.whereType<WidgetSpan>().length, 2);
    expect((spans.first as WidgetSpan).child, isA<SizedBox>().having((box) => box.width, 'width', 6));
  });

  testWidgets('automatic rows grow and shrink for spanning children', (tester) async {
    for (final (count, expectedHeight) in [(1, 20.0), (5, 70.0), (1, 20.0)]) {
      await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
        child: Align(alignment: Alignment.topLeft, child: figmaAutomaticGrid(
          columnSizes: [25.px, 25.px],
          rowSizes: [],
          columnGap: 5,
          rowGap: 5,
          reversePaintOrder: true,
          children: [
            for (var i = 0; i < count; i++)
              GridPlacement(columnSpan: i == 0 ? 2 : 1, child: const SizedBox(height: 20)),
          ],
        )),
      ));
      expect(tester.takeException(), isNull);
      expect(tester.getSize(find.byType(LayoutGrid)).height, expectedHeight);
      final placements = tester.widgetList<GridPlacement>(find.byType(GridPlacement)).toList();
      expect(placements.last.rowStart, 0);
      expect(placements.last.columnSpan, 2);
      expect(placements.first.rowStart, count == 5 ? 2 : 0);
    }
  });

  testWidgets('the export switches between the automatic grid and the wide layout', (tester) async {
    for (final (width, expectedHeight) in [(120.0, 45.0), (239.0, 45.0), (240.0, 24.0)]) {
      await tester.pumpWidget(MaterialApp(home: Align(
        alignment: Alignment.topLeft,
        child: SizedBox(width: width, child: CatalogFigmaView()),
      )));
      expect(tester.takeException(), isNull);
      expect(tester.getSize(find.byType(CatalogFigmaView)), Size(width, expectedHeight));
      if (width < 240) {
        expect(tester.widget<Text>(find.text('OK')).style!.fontVariations!.single.value, 550);
      }
    }
  });

  testWidgets('the downloaded app and standalone widget build with Material UI', (tester) async {
    await tester.pumpWidget(const app.FigmaToCodeApp());
    expect(tester.takeException(), isNull);
    expect(find.byType(MaterialApp), findsOneWidget);
    await tester.pumpWidget(MaterialApp(home: widget.BadgesFigmaView()));
    expect(tester.takeException(), isNull);
    expect(find.byType(widget.BadgesFigmaView), findsOneWidget);
  });

  testWidgets('a multi-selection snippet builds one widget containing both roots', (tester) async {
    await tester.pumpWidget(MaterialApp(home: multiView()));
    expect(tester.takeException(), isNull);
    expect(find.byType(FigmaLayerStack), findsNWidgets(2));
  });

  testWidgets('centered and scaled overlays follow their host width', (tester) async {
    Rect bounds(Color color) => tester.getRect(find.byWidgetPredicate((w) =>
      w is DecoratedBox && w.decoration is BoxDecoration && (w.decoration as BoxDecoration).color == color));
    for (final width in [160.0, 240.0]) {
      await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
        child: Align(alignment: Alignment.topLeft, child: SizedBox(width: width,
          child: responsiveOverlays()))));
      expect(tester.takeException(), isNull);
      expect(bounds(const Color(0xffff0000)).left, closeTo(width / 2 - 20, 0.001));
      expect(bounds(const Color(0xff0000ff)).left, closeTo(width / 4, 0.001));
      expect(bounds(const Color(0xff0000ff)).width, closeTo(width / 4, 0.001));
      await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
        child: Align(alignment: Alignment.topLeft, child: SizedBox(width: width,
          child: layeredOverlays()))));
      expect(tester.takeException(), isNull);
      expect(find.byType(FigmaLayerStack), findsOneWidget);
      expect(bounds(const Color(0xff00ff00)).left, closeTo(width / 2 - 65, 0.001));
      expect(bounds(const Color(0xff00ff00)).height, 30);
      expect(bounds(const Color(0xff00ff00)).bottom, 20);
      await tester.pumpWidget(Directionality(textDirection: TextDirection.rtl,
        child: Align(alignment: Alignment.topLeft, child: SizedBox(width: width,
          child: cappedRow()))));
      expect(tester.takeException(), isNull);
      expect(bounds(const Color(0xffff0000)).width, closeTo(40, 0.001));
      expect(bounds(const Color(0xff0000ff)).left, closeTo(30, 0.001));
      expect(bounds(const Color(0xff0000ff)).top, 10);
      expect(bounds(const Color(0xff0000ff)).width, closeTo(width - 30, 0.001));
    }
  });

  testWidgets('flow size, overlay origin, and hit order', (tester) async {
    const red = Color(0xffff0000), green = Color(0xff00ff00), blue = Color(0xff0000ff);
    Rect bounds(Color color) => tester.getRect(find.byWidgetPredicate((w) =>
      w is DecoratedBox && w.decoration is BoxDecoration && (w.decoration as BoxDecoration).color == color));
    Color? hit(double x, [double y = 10]) => tester.hitTestOnBinding(Offset(x, y)).path
      .map((e) => e.target).whereType<RenderDecoratedBox>()
      .map((box) => box.decoration).whereType<BoxDecoration>().first.color;
    for (final reverse in [false, true]) {
      for (final width in [160.0, 80.0]) {
        await tester.pumpWidget(Directionality(textDirection: reverse ? TextDirection.rtl : TextDirection.ltr,
          child: Align(alignment: Alignment.topLeft, child: SizedBox(width: width,
            child: reverse ? view1() : view0()))));
        expect(tester.takeException(), isNull);
        expect(bounds(green).left, 15);
        expect(bounds(green).height, 30);
        expect(hit(20, 2), green);
        expect(bounds(blue).left, 30);
        expect(bounds(blue).width, width - 30);
        expect(hit(20), reverse ? red : green);
        expect(hit(35), reverse ? red : blue);
        expect(hit(45), reverse ? green : blue);
      }
    }
  });

  testWidgets('round zero-length dashes paint dots inside the expanded line bounds', (tester) async {
    await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
      child: Align(alignment: Alignment.topLeft, child: dottedRule())));
    expect(tester.takeException(), isNull);
    final painted = find.byWidgetPredicate((widget) =>
      widget is CustomPaint && widget.painter is FigmaLinePainter);
    expect(tester.getSize(painted), const Size(24, 4));
    expect(painted, paints
      ..circle(x: 2, y: 2, radius: 2)
      ..circle(x: 10, y: 2, radius: 2)
      ..circle(x: 18, y: 2, radius: 2));
  });
}
`,
      );
      const options = { cwd, encoding: "utf8", timeout: 90000 };
      const offline = spawnSync(
        "flutter",
        ["pub", "get", "--offline"],
        options,
      );
      if (offline.status !== 0)
        execFileSync("flutter", ["pub", "get"], options);
      const packageConfig = readFileSync(
        join(cwd, ".dart_tool", "package_config.json"),
        "utf8",
      );
      expect(packageConfig).toContain('"test_api"');
      const result = spawnSync(
        "flutter",
        ["test", "--no-pub", "--reporter=expanded"],
        {
          ...options,
          timeout: 180000,
        },
      );
      if (result.status !== 0)
        throw new Error(
          [result.error?.message, result.stdout, result.stderr]
            .filter(Boolean)
            .join("\n"),
        );
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  },
  370000,
);
