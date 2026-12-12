export const composeFillHelper = `fun figmaFillSizes(space: Float, minimums: List<Float>, maximums: List<Float>): List<Float> {
    var low = 0f
    var high = space.coerceAtLeast(0f)
    repeat(40) {
        val share = (low + high) / 2
        var total = 0f
        for (i in minimums.indices) total += share.coerceIn(minimums[i], maximums[i])
        if (total > space) high = share else low = share
    }
    return minimums.indices.map { low.coerceIn(minimums[it], maximums[it]) }
}`;
