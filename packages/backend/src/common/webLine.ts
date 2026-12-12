import { encode } from "html-entities";
import type { NormalizedNode } from "../normalizedNode";
import {
  htmlColorFromFills,
  processColorWithVariable,
} from "../html/builderImpl/htmlColor";
import { formatStyleAttribute } from "./commonFormatAttributes";
import { hasStrokeDashes, lineCap } from "./commonStroke";
import { formatMultipleJSXArray } from "./parseJSX";
import { retrieveTopFill } from "./retrieveFill";
import { svgDefinitionId } from "./svgDefinition";

type Line = NormalizedNode<"LINE">;

function resolvedEnds(node: Line) {
  return (
    node.width > 0 && node.strokeGeometry?.some((path) => path.data.trim())
  );
}

export function webLineCap(node: Line) {
  return resolvedEnds(node) || lineCap(node);
}

function linePaint(
  node: Line,
  jsx: boolean,
  weight: number,
  solid: () => string,
) {
  const paint = retrieveTopFill(node.strokes);
  if (paint?.type !== "GRADIENT_LINEAR" || !paint.gradientStops.length)
    return { color: solid(), defs: "" };
  // A line has zero layout height. Use the painted stroke's coordinate space
  // instead of objectBoundingBox, which is empty for a horizontal SVG line.
  const [start, end] = paint.gradientHandlePositions;
  const point = (p: typeof start, n: number) =>
    `x${n}="${p.x * node.width}" y${n}="${(p.y - 0.5) * weight}"`;
  const stops = paint.gradientStops
    .map((stop) => {
      const color = processColorWithVariable({
        ...stop,
        opacity: (stop.color.a ?? 1) * (paint.opacity ?? 1),
      });
      return `<stop offset="${stop.position}" ${jsx ? "stopColor" : "stop-color"}="${encode(color)}" />`;
    })
    .join("");
  const coords = `${point(start, 1)} ${point(end, 2)}`;
  const id = svgDefinitionId("line", node.id, coords + stops);
  return {
    color: `url(#${id})`,
    defs: `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" ${coords}>${stops}</linearGradient></defs>`,
  };
}

export function webStrokeLine(
  node: Line,
  jsx: boolean,
  solid = () => htmlColorFromFills(node.strokes),
) {
  const weight = node.strokeWeight;
  if (!node.strokes.length || typeof weight !== "number" || weight <= 0)
    return "";
  const { color, defs } = linePaint(node, jsx, weight, solid);
  if (!color) return "";
  const style = formatStyleAttribute(
    formatMultipleJSXArray(
      {
        display: "block",
        width: "100%",
        height: `${weight}px`,
        overflow: "visible",
        transform: "translateY(-50%)",
      },
      jsx,
    ),
    jsx,
  );
  const viewBox =
    node.width > 0
      ? ` viewBox="0 ${-weight / 2} ${node.width} ${weight}" preserveAspectRatio="none"`
      : "";
  const y = node.width > 0 ? "0" : "50%";
  const cap = lineCap(node);
  const dash = hasStrokeDashes(node)
    ? ` ${jsx ? "strokeDasharray" : "stroke-dasharray"}="${node.dashPattern.join(" ")}"`
    : "";
  const capAttribute = cap
    ? ` ${jsx ? "strokeLinecap" : "stroke-linecap"}="${cap.toLowerCase()}"`
    : "";
  const body = resolvedEnds(node)
    ? node.strokeGeometry
        ?.map(
          (path) =>
            `<path d="${encode(path.data)}" fill="${encode(color)}" ${jsx ? "fillRule" : "fill-rule"}="${path.windingRule === "EVENODD" ? "evenodd" : "nonzero"}" />`,
        )
        .join("")
    : `<line x1="0" y1="${y}" x2="100%" y2="${y}" stroke="${encode(color)}" ${jsx ? "strokeWidth" : "stroke-width"}="${weight}"${capAttribute}${dash} />`;
  return `<svg aria-hidden="true"${style}${viewBox}>${defs}${body}</svg>`;
}
