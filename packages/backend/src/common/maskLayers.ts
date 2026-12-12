import type { RGBA } from "../api_types";
import { getCommonRadius } from "./commonRadius";
import type { PathCommand } from "./shapeOutline";
import type { NormalizedNode } from "../normalizedNode";
import { getVisibleNodes } from "./nodeVisibility";

export function isMaskLayer(node: NormalizedNode) {
  return "isMask" in node && node.isMask === true;
}

// Match the sRGB channel weights used by CSS luminance masks.
function luminance({ r, g, b }: RGBA) {
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

/** Opacity of a filled clip. Nonuniform alpha and strokes need a separate mask pass. */
export function uniformMaskOpacity(node: NormalizedNode): number | undefined {
  if (!("isMask" in node) || !node.isMask) return;
  if (node.strokes.length) return;
  // Figma vector masks use fill regions even for gradients, images, and effects.
  if (node.maskType === "VECTOR") {
    if (node.opacity === 0) return 0;
    const hasCoverage = node.fills.some((paint) => {
      if (paint.visible === false || paint.opacity === 0) return false;
      if (paint.type === "SOLID") return paint.color.a !== 0;
      if ("gradientStops" in paint)
        return paint.gradientStops.some((stop) => stop.color.a !== 0);
      return true;
    });
    return hasCoverage ? 1 : 0;
  }
  if (node.effects.some((effect) => effect.visible !== false)) return;
  const brightness = node.maskType === "LUMINANCE";
  let coverage = 0;
  for (const paint of node.fills) {
    if (paint.visible === false || paint.opacity === 0) continue;
    if (paint.blendMode && paint.blendMode !== "NORMAL") return;
    const composite = (color: RGBA) => {
      const alpha = (paint.opacity ?? 1) * (color.a ?? 1);
      return (
        coverage * (1 - alpha) + (brightness ? luminance(color) : 1) * alpha
      );
    };
    if (paint.type === "SOLID") coverage = composite(paint.color);
    else if ("gradientStops" in paint && paint.gradientStops.length) {
      const first = composite(paint.gradientStops[0].color);
      if (!paint.gradientStops.every(({ color }) => composite(color) === first))
        return;
      coverage = first;
    } else return;
  }
  return Math.min(1, Math.max(0, coverage * (node.opacity ?? 1)));
}

const rectanglePath: readonly PathCommand[] = [
  ["M", [0, 0]],
  ["L", [1, 0]],
  ["L", [1, 1]],
  ["L", [0, 1]],
  ["Z"],
];

export function maskLayerGroups<T>(
  nodes: readonly NormalizedNode[],
  resolve: (node: NormalizedNode) => T | undefined,
) {
  const groups: (
    | { kind: "layer"; node: NormalizedNode }
    | { kind: "mask"; mask: T; layers: NormalizedNode[] }
  )[] = [];
  let active: NormalizedNode[] | undefined;
  for (const node of getVisibleNodes(nodes)) {
    if (isMaskLayer(node)) {
      const mask = resolve(node);
      if (mask !== undefined) {
        active = [];
        groups.push({ kind: "mask", mask, layers: active });
        continue;
      }
      active = undefined;
    }
    // Figma ends a sibling mask at a frame or component with Clip content on.
    if ("clipsContent" in node && node.clipsContent) active = undefined;
    if (active) active.push(node);
    else groups.push({ kind: "layer", node });
  }
  return groups;
}

export function rectangleMask(node: NormalizedNode): readonly PathCommand[] {
  const radius = getCommonRadius(node);
  const [tl, tr, br, bl] =
    "all" in radius
      ? [radius.all, radius.all, radius.all, radius.all]
      : [
          radius.topLeft,
          radius.topRight,
          radius.bottomRight,
          radius.bottomLeft,
        ];
  const { width, height } = node;
  if (!width || !height || !(tl || tr || br || bl)) return rectanglePath;
  const scale = Math.min(
    1,
    width / (tl + tr),
    width / (bl + br),
    height / (tl + bl),
    height / (tr + br),
  );
  const [a, b, c, d] = [tl, tr, br, bl].map((value) => value * scale);
  const k = 1 - 0.552284749831;
  const p = (x: number, y: number) => [x / width, y / height] as const;
  return [
    ["M", p(a, 0)],
    ["L", p(width - b, 0)],
    ["C", p(width - k * b, 0), p(width, k * b), p(width, b)],
    ["L", p(width, height - c)],
    [
      "C",
      p(width, height - k * c),
      p(width - k * c, height),
      p(width - c, height),
    ],
    ["L", p(d, height)],
    ["C", p(k * d, height), p(0, height - k * d), p(0, height - d)],
    ["L", p(0, a)],
    ["C", p(0, k * a), p(k * a, 0), p(a, 0)],
    ["Z"],
  ];
}
