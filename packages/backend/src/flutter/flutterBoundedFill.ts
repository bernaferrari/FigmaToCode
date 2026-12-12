// Water filling with per-layer lower and upper bounds. A binary search avoids
// depending on the order in which a row reaches its caps.
export const flutterFillHelper = `List<double> figmaFillSizes(double space, List<double> minimums, List<double> maximums) {
  var low = 0.0;
  var high = space > 0 ? space : 0.0;
  for (var step = 0; step < 40; step++) {
    final share = (low + high) / 2;
    var total = 0.0;
    for (var i = 0; i < minimums.length; i++) {
      total += share.clamp(minimums[i], maximums[i]);
    }
    if (total > space) {
      high = share;
    } else {
      low = share;
    }
  }
  return List.generate(minimums.length, (i) => low.clamp(minimums[i], maximums[i]).toDouble());
}`;
