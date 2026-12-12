import {
  pathNumber,
  shapeOutline,
  type ShapeOutline,
} from "../common/shapeOutline";
import type { NormalizedNode } from "../normalizedNode";
import { lineCap, miterLimit } from "../common/commonStroke";

export function flutterOutline(node: NormalizedNode) {
  return node.type === "VECTOR" ||
    node.type === "ELLIPSE" ||
    node.type === "BOOLEAN_OPERATION" ||
    node.fillGeometry?.length
    ? shapeOutline(node)
    : undefined;
}

export function flutterOutlineBorder(
  outline: ShapeOutline,
  side: string,
  node: NormalizedNode,
): string {
  const cap = lineCap(node)?.toLowerCase();
  const join = node.strokeJoin?.toLowerCase();
  const limit = miterLimit(node);
  const dashes =
    "dashPattern" in node &&
    node.dashPattern?.some((length) => length > 0) &&
    node.dashPattern.every((length) => Number.isFinite(length) && length >= 0)
      ? node.dashPattern
      : undefined;
  const options = [
    `side: ${side || "BorderSide.none"}`,
    outline.strokeOnly && "strokeOnly: true",
    cap && `cap: StrokeCap.${cap}`,
    join && `join: StrokeJoin.${join}`,
    limit && `miterLimit: ${limit}`,
    side && dashes && `dashes: [${dashes.join(", ")}]`,
  ]
    .filter(Boolean)
    .join(", ");
  return `FigmaOutlineBorder((rect) => ${flutterPath(outline, true)}, ${options})`;
}

export function flutterPath(outline: ShapeOutline, scaled: boolean): string {
  const methods = {
    M: "moveTo",
    L: "lineTo",
    Q: "quadraticBezierTo",
    C: "cubicTo",
    Z: "close",
  };
  const commands = outline.commands.map(
    ([command, ...points]) =>
      `..${methods[command]}(${points
        .flatMap(([x, y]) => [
          `rect.left + ${scaled ? "rect.width * " : ""}${pathNumber(x)}`,
          `rect.top + ${scaled ? "rect.height * " : ""}${pathNumber(y)}`,
        ])
        .join(", ")})`,
  );
  if (outline.evenOdd) commands.unshift("..fillType = PathFillType.evenOdd");
  return `Path()\n  ${commands.join("\n  ")}`;
}

export const flutterOutlineHelper = `class FigmaOutlineBorder extends ShapeBorder {
  const FigmaOutlineBorder(this.build, {
    this.side = BorderSide.none,
    this.strokeOnly = false,
    this.cap = StrokeCap.butt,
    this.join = StrokeJoin.miter,
    this.miterLimit = 4,
    this.dashes = const [],
  });

  final Path Function(Rect) build;
  final BorderSide side;
  final bool strokeOnly;
  final StrokeCap cap;
  final StrokeJoin join;
  final double miterLimit;
  final List<double> dashes;

  @override
  EdgeInsetsGeometry get dimensions => EdgeInsets.zero;

  @override
  Path getOuterPath(Rect rect, {TextDirection? textDirection}) => build(rect);

  @override
  Path getInnerPath(Rect rect, {TextDirection? textDirection}) => build(rect);

  @override
  ShapeBorder scale(double t) => FigmaOutlineBorder(
    build, side: side.scale(t), strokeOnly: strokeOnly, cap: cap, join: join, miterLimit: miterLimit, dashes: dashes,
  );

  @override
  void paint(Canvas canvas, Rect rect, {TextDirection? textDirection}) {
    if (side.style == BorderStyle.none || side.width <= 0) return;
    final path = build(rect);
    final paint = side.toPaint()
      ..strokeCap = cap
      ..strokeJoin = join
      ..strokeMiterLimit = miterLimit;
    final alignment = strokeOnly ? BorderSide.strokeAlignCenter : side.strokeAlign;
    canvas.save();
    if (alignment != BorderSide.strokeAlignCenter) {
      paint.strokeWidth *= 2;
      final clip = alignment < 0 ? path : Path.combine(
        PathOperation.difference,
        Path()..addRect(path.getBounds().inflate(side.width * miterLimit)),
        path,
      );
      canvas.clipPath(clip);
    }
    if (dashes.isEmpty) {
      canvas.drawPath(path, paint);
    } else {
      _paintDashes(canvas, path, paint);
    }
    canvas.restore();
  }

  void _paintDashes(Canvas canvas, Path path, Paint paint) {
    for (final contour in path.computeMetrics()) {
      final runs = <(double, double)>[];
      var start = 0.0;
      var index = 0;
      while (start < contour.length) {
        final interval = dashes[index % dashes.length];
        final end = (start + interval).clamp(start, contour.length).toDouble();
        if (index.isEven) {
          if (end > start) {
            runs.add((start, end));
          } else if (interval == 0 && cap != StrokeCap.butt) {
            final tangent = contour.getTangentForOffset(start);
            if (tangent != null) {
              final dot = Paint()..color = paint.color;
              final half = paint.strokeWidth / 2;
              if (cap == StrokeCap.round) {
                canvas.drawCircle(tangent.position, half, dot);
              } else {
                canvas.save();
                canvas.translate(tangent.position.dx, tangent.position.dy);
                canvas.rotate(-tangent.angle);
                canvas.drawRect(Rect.fromLTRB(-half, -half, half, half), dot);
                canvas.restore();
              }
            }
          }
        }
        start = end;
        index++;
      }
      // A dash crossing the start of a closed contour needs a join at the seam.
      if (contour.isClosed && runs.isNotEmpty &&
          runs.first.$1 == 0 && runs.last.$2 == contour.length) {
        final (start, end) = runs.removeAt(0);
        final first = contour.extractPath(start, end);
        if (runs.isEmpty) {
          canvas.drawPath(first..close(), paint);
        } else {
          final (start, end) = runs.removeLast();
          canvas.drawPath(contour.extractPath(start, end)
            ..extendWithPath(first, Offset.zero), paint);
        }
      }
      for (final (start, end) in runs) {
        canvas.drawPath(contour.extractPath(start, end), paint);
      }
    }
  }
}`;
