import type { NormalizedNode } from "../normalizedNode";
import { htmlGradientFromFills } from "../html/builderImpl/htmlColor";
import { getCommonRadius } from "./commonRadius";
import { formatStyleAttribute } from "./commonFormatAttributes";
import { formatWithJSX } from "./parseJSX";
import { numberToFixedString as num } from "./numToAutoFixed";
import {
  isMaskLayer,
  maskLayerGroups,
  rectangleMask,
  uniformMaskOpacity,
} from "./maskLayers";
import {
  fullEllipsePath,
  pathNumber,
  shapeOutline,
  svgPathData,
  type PathCommand,
} from "./shapeOutline";

function pathClip(
  node: NormalizedNode,
  commands: readonly PathCommand[],
  evenOdd = false,
): string {
  const angle =
    (-((node.rotation ?? 0) + (node.cumulativeRotation ?? 0)) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const path = svgPathData(commands, ([x, y]) => [
    node.x + x * node.width * cos - y * node.height * sin,
    node.y + x * node.width * sin + y * node.height * cos,
  ]);
  return `path(${evenOdd ? "evenodd, " : ""}'${path}')`;
}

export function webMaskClip(node: NormalizedNode) {
  if (node.parent?.layoutMode !== "NONE" || !isMaskLayer(node)) return;
  const clip = webMaskPath(node);
  if (!clip) return;
  const opacity = uniformMaskOpacity(node);
  if (opacity !== undefined) return { clip, opacity, styles: [] };
  const gradient = webGradientMask(node);
  if (gradient) return { clip, ...gradient };
}

// The clipping path and gradient share the parent's coordinate system.
// A rotated paint would need its own transform independent of the content.
function webGradientMask(node: NormalizedNode) {
  if (
    !("maskType" in node) ||
    node.maskType === "VECTOR" ||
    node.strokes.length ||
    node.effects.some((effect) => effect.visible !== false) ||
    (node.rotation ?? 0) + (node.cumulativeRotation ?? 0) !== 0
  )
    return;
  const paints = node.fills.filter(
    (fill) => fill.visible !== false && fill.opacity !== 0,
  );
  const paint = paints[0];
  if (
    paints.length !== 1 ||
    (paint.type !== "GRADIENT_LINEAR" && paint.type !== "GRADIENT_RADIAL") ||
    (paint.blendMode && paint.blendMode !== "NORMAL") ||
    paint.gradientStops.length < 2 ||
    paint.gradientHandlePositions.length <
      (paint.type === "GRADIENT_LINEAR" ? 2 : 3)
  )
    return;
  return {
    opacity: (node.opacity ?? 1) * (paint.opacity ?? 1),
    styles: [
      ["mask-image", htmlGradientFromFills({ ...paint, opacity: 1 }, node)],
      ["mask-mode", node.maskType === "LUMINANCE" ? "luminance" : "alpha"],
      ["mask-position", `${num(node.x)}px ${num(node.y)}px`],
      ["mask-size", `${num(node.width)}px ${num(node.height)}px`],
      ["mask-repeat", "no-repeat"],
    ],
  };
}

function webMaskPath(node: NormalizedNode): string | undefined {
  const rotated = Boolean(
    (node.rotation ?? 0) + (node.cumulativeRotation ?? 0),
  );
  if (node.type !== "ELLIPSE" && node.type !== "RECTANGLE") {
    const outline = shapeOutline(node);
    if (outline && !outline.strokeOnly)
      return pathClip(node, outline.commands, outline.evenOdd);
    return;
  }
  const px = (value: number) => `${num(value)}px`;
  if (node.type === "ELLIPSE") {
    const outline = shapeOutline(node);
    if (outline) return pathClip(node, outline.commands, outline.evenOdd);
    if (rotated) return pathClip(node, fullEllipsePath());
    return `ellipse(${px(node.width / 2)} ${px(node.height / 2)} at ${px(node.x + node.width / 2)} ${px(node.y + node.height / 2)})`;
  }
  if (rotated) return pathClip(node, rectangleMask(node));
  const radius = getCommonRadius(node);
  const corners =
    "all" in radius
      ? [radius.all]
      : [
          radius.topLeft,
          radius.topRight,
          radius.bottomRight,
          radius.bottomLeft,
        ];
  const round = corners.some(Boolean)
    ? ` round ${corners.map(px).join(" ")}`
    : "";
  return `inset(${px(node.y)} calc(100% - ${px(node.x + node.width)}) calc(100% - ${px(node.y + node.height)}) ${px(node.x)}${round})`;
}

export async function renderWebLayers(
  nodes: readonly NormalizedNode[],
  render: (node: NormalizedNode) => Promise<string>,
  jsx: boolean,
  reportWarning?: (message: string) => void,
): Promise<string> {
  const groups = maskLayerGroups(nodes, (node) => {
    const clip = webMaskClip(node);
    if (!clip && isMaskLayer(node))
      reportWarning?.(
        `${node.name || node.id}: The web export does not preserve this clipping mask.`,
      );
    return clip;
  });
  return (
    await Promise.all(
      groups.map(async (group) => {
        if (group.kind === "layer") return render(group.node);
        const {
          mask: { clip, opacity, styles: paintStyles },
          layers,
        } = group;
        if (opacity === 0) return "";
        const content = (await Promise.all(layers.map(render))).join("");
        if (!content) return "";
        const styles = [
          ["position", "absolute"],
          ["inset", "0"],
          ["clip-path", clip],
          ...paintStyles,
        ];
        if (opacity < 1) styles.push(["opacity", String(pathNumber(opacity))]);
        return `\n<div${formatStyleAttribute(
          styles.map(([key, value]) => formatWithJSX(key, jsx, value)),
          jsx,
        )}>${content}\n</div>`;
      }),
    )
  ).join("");
}
