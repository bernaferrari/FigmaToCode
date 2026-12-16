import type { GradientPaint } from "../api_types";

export function diamondGeometry(fill: GradientPaint) {
  const [o, a, b] = fill.gradientHandlePositions;
  if (!o || !a || !b || fill.gradientStops.length < 2) return;
  const x = a.x - o.x,
    y = a.y - o.y;
  const u = b.x - o.x,
    v = b.y - o.y;
  if (!(Math.abs(x * v - y * u) > 1e-10)) return;
  return {
    center: `const Alignment(${2 * o.x - 1}, ${2 * o.y - 1})`,
    main: `const Offset(${x}, ${y})`,
    cross: `const Offset(${u}, ${v})`,
  };
}

// Partition the canvas, not the widget tree. Each quadrant paints the same
// decoration, including its outline and shadows, with its own linear ramp.
export const flutterDiamond = `class FigmaDiamondDecoration extends Decoration {
  const FigmaDiamondDecoration({required this.decorate, required this.center,
    required this.main, required this.cross, required this.colors, required this.stops});

  final Decoration Function(Gradient?) decorate;
  final Alignment center;
  final Offset main, cross;
  final List<Color> colors;
  final List<double> stops;

  @override
  EdgeInsetsGeometry get padding => decorate(null).padding;

  @override
  Path getClipPath(Rect rect, TextDirection direction) =>
      decorate(null).getClipPath(rect, direction);

  @override
  bool hitTest(Size size, Offset position, {TextDirection? textDirection}) =>
      decorate(null).hitTest(size, position, textDirection: textDirection);

  @override
  BoxPainter createBoxPainter([VoidCallback? onChanged]) => _DiamondPainter(this, onChanged);
}

class _DiamondPainter extends BoxPainter {
  _DiamondPainter(this.fill, VoidCallback? onChanged) : super(onChanged);
  final FigmaDiamondDecoration fill;

  @override
  void paint(Canvas canvas, Offset offset, ImageConfiguration configuration) {
    final size = configuration.size!;
    if (size.isEmpty) return;
    final origin = fill.center.withinRect(offset & size);
    final a = fill.main.scale(size.width, size.height);
    final b = fill.cross.scale(size.width, size.height);
    final basis = Matrix4.identity()
      ..setEntry(0, 0, a.dx)..setEntry(1, 0, a.dy)
      ..setEntry(0, 1, b.dx)..setEntry(1, 1, b.dy)
      ..setEntry(0, 3, origin.dx)..setEntry(1, 3, origin.dy);
    final inverse = Matrix4.inverted(basis);
    final det = a.dx * b.dy - a.dy * b.dx;
    for (final i in const [-1.0, 1.0]) {
      for (final j in const [-1.0, 1.0]) {
        // In handle coordinates the stop position is |u| + |v|.
        // Convert its derivative to pixels, then to a linear gradient axis.
        final g = Offset(i * b.dy - j * a.dy, j * a.dx - i * b.dx) / det;
        final axis = g / g.distanceSquared;
        final gradient = LinearGradient(
          begin: fill.center,
          end: fill.center + Alignment(2 * axis.dx / size.width, 2 * axis.dy / size.height),
          colors: fill.colors, stops: fill.stops,
        );
        canvas.save();
        canvas.transform(basis.storage);
        final bounds = canvas.getLocalClipBounds().expandToInclude(Rect.zero);
        canvas.clipRect(Rect.fromLTRB(i < 0 ? bounds.left : 0, j < 0 ? bounds.top : 0,
            i < 0 ? 0 : bounds.right, j < 0 ? 0 : bounds.bottom), doAntiAlias: false);
        canvas.transform(inverse.storage);
        final painter = fill.decorate(gradient).createBoxPainter(onChanged ?? () {});
        painter.paint(canvas, offset, configuration);
        painter.dispose();
        canvas.restore();
      }
    }
  }
}`;
