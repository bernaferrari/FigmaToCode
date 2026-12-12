import { svgDefinitionId } from "./svgDefinition";
import { encode } from "html-entities";
import { htmlColor, htmlColorFromFill } from "../html/builderImpl/htmlColor";
import type { NormalizedNode } from "../normalizedNode";
import { retrieveTopFill } from "./retrieveFill";
import {
  pathNumber,
  shapeOutline,
  svgPathData,
  type ShapeOutline,
} from "./shapeOutline";
import {
  commonStroke,
  hasStrokeDashes,
  lineCap,
  miterLimit,
} from "./commonStroke";
import { formatStyleAttribute } from "./commonFormatAttributes";
import { formatWithJSX } from "./parseJSX";

function outsideStrokeMask(
  node: NormalizedNode,
  outline: ShapeOutline,
  d: string,
  width: number,
  jsx: boolean,
) {
  // The stroke is measured in CSS pixels even when the normalized viewBox
  // is resized. Allow a one-pixel viewport and the full miter extension.
  const padding = width * (miterLimit(node) ?? 4) + 1;
  let left = 0,
    top = 0,
    right = 1,
    bottom = 1;
  for (const [, ...points] of outline.commands) {
    for (const [x, y] of points) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  const region = `x="${pathNumber(left - padding)}" y="${pathNumber(top - padding)}" width="${pathNumber(right - left + 2 * padding)}" height="${pathNumber(bottom - top + 2 * padding)}"`;
  const rule = jsx ? "fillRule" : "fill-rule";
  const contents = `<rect ${region} fill="white" /><path d="${d}" ${rule}="${outline.evenOdd ? "evenodd" : "nonzero"}" fill="black" />`;
  const id = svgDefinitionId("stroke", node.id, contents);
  return {
    id,
    definition: `<defs><mask id="${id}" maskUnits="userSpaceOnUse" ${region}>${contents}</mask></defs>`,
  };
}

function solidOutline(node: NormalizedNode) {
  const fill = retrieveTopFill(node.fills);
  const stroke = retrieveTopFill(node.strokes);
  if ((fill && fill.type !== "SOLID") || (stroke && stroke.type !== "SOLID"))
    return;
  const outline = shapeOutline(node);
  if (outline) return { outline, fill, stroke };
}

export const webCanRenderOutline = (node: NormalizedNode) =>
  Boolean(solidOutline(node));

export function vectorPlaceholderMessage(
  node: NormalizedNode,
  embedVectors: boolean,
) {
  const prefix = `${node.name || node.id}: `;
  if (embedVectors && node.canBeFlattened)
    return prefix + "Could not embed the SVG. This vector uses a placeholder.";
  return (
    prefix +
    (embedVectors
      ? "This vector uses a placeholder."
      : "This vector uses a placeholder. Enable Embed vectors to export its path.")
  );
}

export function webOutline(
  node: NormalizedNode,
  jsx: boolean,
): string | undefined {
  const shape = solidOutline(node);
  if (!shape) return;
  const { outline, fill, stroke } = shape;
  const attribute = (svg: string, react: string, value?: string | number) =>
    value === undefined
      ? ""
      : ` ${jsx ? react : svg}="${encode(String(value))}"`;
  const widths = commonStroke(node);
  const width = widths
    ? "all" in widths
      ? widths.all
      : Math.max(widths.top, widths.right, widths.bottom, widths.left)
    : 0;
  const dashes =
    "dashPattern" in node && hasStrokeDashes(node)
      ? node.dashPattern?.join(" ")
      : undefined;
  const d = svgPathData(outline.commands);
  const hasStroke = stroke && width > 0;
  const clipInside = !outline.strokeOnly && node.strokeAlign === "INSIDE";
  const outside =
    hasStroke && !outline.strokeOnly && node.strokeAlign === "OUTSIDE"
      ? outsideStrokeMask(node, outline, d, width, jsx)
      : undefined;
  const paintAttributes = [
    attribute(
      "fill",
      "fill",
      fill && !outline.strokeOnly ? htmlColorFromFill(fill) : "none",
    ),
    attribute("fill-rule", "fillRule", outline.evenOdd ? "evenodd" : undefined),
  ];
  const strokeAttributes: string[] = [];
  if (hasStroke) {
    strokeAttributes.push(
      attribute("stroke", "stroke", htmlColorFromFill(stroke)),
      attribute(
        "stroke-width",
        "strokeWidth",
        clipInside || outside ? width * 2 : width,
      ),
      attribute("vector-effect", "vectorEffect", "non-scaling-stroke"),
      attribute("stroke-dasharray", "strokeDasharray", dashes),
      attribute(
        "stroke-linecap",
        "strokeLinecap",
        lineCap(node)?.toLowerCase(),
      ),
      attribute(
        "stroke-linejoin",
        "strokeLinejoin",
        node.strokeJoin?.toLowerCase(),
      ),
      attribute("stroke-miterlimit", "strokeMiterlimit", miterLimit(node)),
    );
  }
  const filters = node.effects.flatMap((effect) => {
    if (effect.visible === false) return [];
    if (effect.type === "LAYER_BLUR") return [`blur(${effect.radius / 2}px)`];
    if (effect.type !== "DROP_SHADOW") return [];
    const { offset, radius, color } = effect;
    return [
      `drop-shadow(${offset.x}px ${offset.y}px ${radius / 2}px ${htmlColor(color, color.a)})`,
    ];
  });
  const styles = [
    ["display", "block"],
    // A zero-sized SVG viewport suppresses painting, even with visible overflow.
    ["width", node.width === 0 ? "1px" : "100%"],
    ["height", node.height === 0 ? "1px" : "100%"],
    ["overflow", "visible"],
  ];
  if (filters.length) styles.push(["filter", filters.join(" ")]);
  const style = formatStyleAttribute(
    styles.map(([key, value]) => formatWithJSX(key, jsx, value)),
    jsx,
  );
  const clip =
    clipInside && hasStroke
      ? formatStyleAttribute(
          [
            formatWithJSX(
              "clip-path",
              jsx,
              `path(${outline.evenOdd ? "evenodd, " : ""}'${d}') view-box`,
            ),
          ],
          jsx,
        )
      : "";
  const fillPath = `<path d="${d}"${paintAttributes.join("")}`;
  const strokeStyle = strokeAttributes.join("");
  const paths = outside
    ? `${outside.definition}${fillPath} /><path d="${d}" fill="none"${strokeStyle} mask="url(#${outside.id})" />`
    : `${fillPath}${strokeStyle}${clip} />`;
  return `<svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"${style}>${paths}</svg>`;
}
