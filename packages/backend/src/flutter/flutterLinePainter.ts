export const flutterLinePainter = `class FigmaLinePainter extends CustomPainter {
  const FigmaLinePainter(this.color, this.pattern, this.cap);

  final Color color;
  final List<double> pattern;
  final StrokeCap cap;

  @override
  void paint(Canvas canvas, Size size) {
    final half = size.height / 2;
    final inset = cap == StrokeCap.butt ? 0.0 : half;
    final length = (size.width - 2 * inset).clamp(0.0, size.width).toDouble();
    final paint = Paint()
      ..color = color
      ..strokeWidth = size.height
      ..strokeCap = cap;
    void drawDash(double start, double end) {
      final from = Offset(inset + start, half);
      final to = Offset(inset + end, half);
      if (start != end) {
        canvas.drawLine(from, to, paint);
      } else if (cap == StrokeCap.round) {
        canvas.drawCircle(from, half, paint);
      } else if (cap == StrokeCap.square) {
        canvas.drawRect(Rect.fromCircle(center: from, radius: half), paint);
      }
    }
    if (pattern.isEmpty) {
      drawDash(0, length);
      return;
    }
    var x = 0.0;
    var index = 0;
    while (x < length) {
      final interval = pattern[index % pattern.length];
      final end = (x + interval).clamp(x, length).toDouble();
      if (index.isEven) drawDash(x, end);
      x = end;
      index++;
    }
  }

  @override
  bool shouldRepaint(covariant FigmaLinePainter oldDelegate) =>
      oldDelegate.color != color || oldDelegate.pattern != pattern || oldDelegate.cap != cap;
}`;
