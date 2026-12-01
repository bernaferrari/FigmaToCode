// Adapted from https://github.com/dtao/nearest-color.
import type { ColorSpec, RGB } from "types";

export function nearestColorFrom(availableColors: readonly string[]) {
  const colors = availableColors.map((source) => ({
    source,
    rgb: parseColor(source),
  }));
  return (needle: string | RGB) => nearestColor(needle, colors);
}

function nearestColor(
  needle: RGB | string,
  colors: readonly ColorSpec[],
): string {
  const target = parseColor(needle);
  let minDistanceSq = Infinity;
  let nearest: ColorSpec | undefined;
  for (const color of colors) {
    const distanceSq =
      (target.r - color.rgb.r) ** 2 +
      (target.g - color.rgb.g) ** 2 +
      (target.b - color.rgb.b) ** 2;
    if (distanceSq < minDistanceSq) {
      minDistanceSq = distanceSq;
      nearest = color;
    }
  }
  if (!nearest) throw new Error("No matching color in palette");
  return nearest.source;
}

function parseColor(source: RGB | string): RGB {
  if (typeof source === "object") return source;

  const match = source.match(/^#?((?:[0-9a-f]{3}){1,2})$/i);
  if (!match) throw Error(`"${source}" is not a valid color`);

  const value = match[1];
  const full =
    value.length === 3
      ? [...value].map((digit) => digit + digit).join("")
      : value;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}
