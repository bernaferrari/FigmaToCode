import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { defaultPluginSettings } from "types/src/defaultSettings";
import { nodesToJSON } from "../altNodes/jsonNodeConversion";
import { renderSelection } from "../common/retrieveUI/convertToCode";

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
    id: String(index),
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
    id: "frame",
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
  "runs the exported Flutter snippets and hit-tests overlapping layers after resize",
  async () => {
    const cwd = mkdtempSync(join(tmpdir(), "figma-flutter-test-"));
    try {
      writeFileSync(
        join(cwd, "pubspec.yaml"),
        `name: layer_tests
environment:
  sdk: '>=3.4.0 <4.0.0'
dependencies:
  flutter:
    sdk: flutter
dev_dependencies:
  flutter_test:
    sdk: flutter
`,
      );
      const views = [];
      for (const reverse of [false, true]) {
        const nodes = await nodesToJSON([frame(reverse)], settings);
        const { files, code } = await renderSelection(nodes, settings);
        expect(files.map((file) => file.name)).toEqual([
          "figma_layer_stack.dart",
        ]);
        for (const file of files)
          writeFileSync(join(cwd, file.name), file.code);
        views.push(`Widget view${Number(reverse)}() => ${code};`);
      }
      writeFileSync(
        join(cwd, "layers_test.dart"),
        `import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'figma_layer_stack.dart';
${views.join("\n")}
void main() {
  testWidgets('flow size, overlay origin, and hit order', (tester) async {
    const red = Color(0xffff0000), green = Color(0xff00ff00), blue = Color(0xff0000ff);
    Rect bounds(Color color) => tester.getRect(find.byWidgetPredicate((w) =>
      w is DecoratedBox && w.decoration is BoxDecoration && (w.decoration as BoxDecoration).color == color));
    Color? hit(double x, [double y = 10]) => tester.hitTestOnBinding(Offset(x, y)).path
      .map((e) => e.target).whereType<RenderDecoratedBox>()
      .map((box) => box.decoration).whereType<BoxDecoration>().first.color;
    for (final reverse in [false, true]) {
      for (final width in [160.0, 80.0]) {
        await tester.pumpWidget(Directionality(textDirection: TextDirection.ltr,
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
}
`,
      );
      const options = { cwd, encoding: "utf8", timeout: 90000 };
      execFileSync("flutter", ["pub", "get", "--offline"], options);
      execFileSync(
        "flutter",
        ["test", "--no-pub", "layers_test.dart"],
        options,
      );
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  },
  190000,
);
