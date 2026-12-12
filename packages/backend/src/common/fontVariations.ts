export function fontVariations(font: FontName): [string, number][] {
  return Object.entries(font.variationSettings ?? {})
    .filter(
      ([axis, value]) =>
        /^[a-zA-Z][a-zA-Z0-9 ]{3}$/.test(axis) &&
        Number.isFinite(value) &&
        value >= -32768 &&
        value < 32768,
    )
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

export function cssFontVariations(font: FontName, quote = '"'): string {
  return fontVariations(font)
    .map(([axis, value]) => `${quote}${axis}${quote} ${value}`)
    .join(", ");
}
