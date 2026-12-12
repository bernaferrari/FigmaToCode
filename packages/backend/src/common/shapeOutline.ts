import type { NormalizedNode } from "../normalizedNode";

type Point = readonly [number, number];
export type PathCommand =
  | readonly ["M" | "L", Point]
  | readonly ["Q", Point, Point]
  | readonly ["C", Point, Point, Point]
  | readonly ["Z"];

export interface ShapeOutline {
  commands: readonly PathCommand[];
  evenOdd: boolean;
  strokeOnly: boolean;
  authored?: true;
}

export const pathNumber = (value: number) => Number(value.toFixed(6));

export function svgPathData(
  commands: readonly PathCommand[],
  project: (point: Point) => Point = (point) => point,
): string {
  return commands
    .map(
      ([verb, ...points]) =>
        verb +
        points.flatMap((point) => project(point).map(pathNumber)).join(" "),
    )
    .join(" ");
}

/** Read the absolute command subset returned by Figma's VectorPath API. */
function parseOutline(
  node: NormalizedNode,
  paths: VectorPaths | undefined,
): ShapeOutline | undefined {
  if (!paths?.length) return;
  const winding = paths[0].windingRule;
  if (paths.some((path) => path.windingRule !== winding)) return;
  const commands: PathCommand[] = [];
  for (const path of paths) {
    const tokens = path.data.trim().split(/[\s,]+/);
    if (tokens[0] !== "M") return;
    for (let index = 0; index < tokens.length;) {
      const next = () => tokens[index++];
      const read = (): Point => [
        Number(next()) / (node.width || 1),
        Number(next()) / (node.height || 1),
      ];
      let command: PathCommand;
      switch (next()) {
        case "M":
          command = ["M", read()];
          break;
        case "L":
          command = ["L", read()];
          break;
        case "Q":
          command = ["Q", read(), read()];
          break;
        case "C":
          command = ["C", read(), read(), read()];
          break;
        case "Z":
          command = ["Z"];
          break;
        default:
          return;
      }
      if (
        !command
          .slice(1)
          .every(
            (point) => Array.isArray(point) && point.every(Number.isFinite),
          )
      )
        return;
      commands.push(command);
    }
  }
  return {
    commands,
    evenOdd: winding === "EVENODD",
    strokeOnly: winding === "NONE",
    authored: true,
  };
}

function polygonOutline(
  node: NormalizedNode<"STAR" | "POLYGON">,
): ShapeOutline | undefined {
  if (!Number.isInteger(node.pointCount) || node.pointCount < 3) return;
  const star = node.type === "STAR";
  const corners = node.pointCount * (star ? 2 : 1);
  const circle = Array.from({ length: corners }, (_, i): Point => {
    const angle = (i / corners) * 2 * Math.PI - Math.PI / 2;
    const radius = star && i % 2 === 1 ? node.innerRadius : 1;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
  const xs = circle.map(([x]) => x);
  const ys = circle.map(([, y]) => y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const width = Math.max(...xs) - left,
    height = Math.max(...ys) - top;
  if (!(width > 0 && height > 0)) return;
  const commands = circle.map(([x, y], i): PathCommand => [
    i === 0 ? "M" : "L",
    [(x - left) / width, (y - top) / height],
  ]);
  return { commands: [...commands, ["Z"]], evenOdd: false, strokeOnly: false };
}

const fullCircle = 2 * Math.PI;
const arcPoint = (angle: number, radius: number): Point => [
  0.5 + radius * Math.cos(angle),
  0.5 + radius * Math.sin(angle),
];

function arcSegments(
  start: number,
  sweep: number,
  radius: number,
): PathCommand[] {
  const segments = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
  const step = sweep / segments;
  const factor = radius * (4 / 3) * Math.tan(step / 4);
  return Array.from({ length: segments }, (_, i) => {
    const a = start + i * step;
    const b = a + step;
    const [x, y] = arcPoint(a, radius);
    const [endX, endY] = arcPoint(b, radius);
    return [
      "C",
      [x - factor * Math.sin(a), y + factor * Math.cos(a)],
      [endX + factor * Math.sin(b), endY - factor * Math.cos(b)],
      [endX, endY],
    ];
  });
}

export function fullEllipsePath(): PathCommand[] {
  return [["M", arcPoint(0, 0.5)], ...arcSegments(0, fullCircle, 0.5), ["Z"]];
}

function ellipseOutline(arc: ArcData | undefined): ShapeOutline | undefined {
  if (!arc) return;
  const { startingAngle: start, endingAngle, innerRadius } = arc;
  const difference = endingAngle - start;
  const full = Math.abs(difference) >= fullCircle - 0.00001;
  if (full && innerRadius === 0) return;
  const sweep = full
    ? fullCircle
    : ((difference % fullCircle) + fullCircle) % fullCircle;
  const end = start + sweep;
  const commands: PathCommand[] = [
    ["M", arcPoint(start, 0.5)],
    ...arcSegments(start, sweep, 0.5),
  ];
  if (innerRadius > 0) {
    const inner = innerRadius / 2;
    if (full) commands.push(["Z"]);
    commands.push(
      [full ? "M" : "L", arcPoint(end, inner)],
      ...arcSegments(end, -sweep, inner),
    );
  } else {
    commands.push(["L", [0.5, 0.5]]);
  }
  return { commands: [...commands, ["Z"]], evenOdd: false, strokeOnly: false };
}

export function shapeOutline(node: NormalizedNode): ShapeOutline | undefined {
  switch (node.type) {
    case "VECTOR":
      return parseOutline(node, node.vectorPaths);
    case "BOOLEAN_OPERATION":
      return parseOutline(node, node.fillGeometry);
    case "POLYGON":
    case "STAR":
      return parseOutline(node, node.fillGeometry) ?? polygonOutline(node);
    case "ELLIPSE":
      return ellipseOutline(node.arcData);
  }
}
