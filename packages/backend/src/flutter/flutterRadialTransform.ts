// Flutter's unit radial gradient uses the shortest side. Map its two unit
// vectors onto the Figma radius handles at paint time, keeping the center fixed.
export const flutterRadialTransform = `class FigmaRadialTransform extends GradientTransform {
  const FigmaRadialTransform(this.center, this.main, this.cross);

  final Alignment center;
  final Offset main;
  final Offset cross;

  @override
  Matrix4? transform(Rect bounds, {TextDirection? textDirection}) {
    if (bounds.isEmpty) return null;
    final origin = center.withinRect(bounds);
    final sx = bounds.width / bounds.shortestSide;
    final sy = bounds.height / bounds.shortestSide;
    return Matrix4.identity()
      ..setEntry(0, 0, main.dx * sx)
      ..setEntry(1, 0, main.dy * sy)
      ..setEntry(0, 1, cross.dx * sx)
      ..setEntry(1, 1, cross.dy * sy)
      ..setEntry(0, 3, origin.dx - sx * (main.dx * origin.dx + cross.dx * origin.dy))
      ..setEntry(1, 3, origin.dy - sy * (main.dy * origin.dx + cross.dy * origin.dy));
  }
}`;
