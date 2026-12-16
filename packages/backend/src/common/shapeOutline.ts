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

/** Read Figma's absolute commands, including compact SVG from fillGeometry. */
function parsePath(
  node: NormalizedNode,
  data: string,
): PathCommand[] | undefined {
  // Keep unknown tokens so a malformed or unsupported command rejects the path.
  const tokens = data.match(
    /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|\S/g,
  );
  if (!tokens || tokens[0] !== "M") return;
  const commands: PathCommand[] = [];
  let index = 0;
  const number = () => {
    if (tokens[index] === "," && Number.isFinite(Number(tokens[index - 1])))
      index++;
    return Number(tokens[index++]);
  };
  const point = (): Point => [
    number() / (node.width || 1),
    number() / (node.height || 1),
  ];
  let verb = "";
  while (index < tokens.length) {
    if (/^[a-z]$/i.test(tokens[index])) verb = tokens[index++];
    let command: PathCommand;
    switch (verb) {
      case "M":
        command = ["M", point()];
        verb = "L"; // Additional coordinate pairs after a move are lines.
        break;
      case "L":
        command = ["L", point()];
        break;
      case "Q":
        command = ["Q", point(), point()];
        break;
      case "C":
        command = ["C", point(), point(), point()];
        break;
      case "Z":
      case "z":
        command = ["Z"];
        verb = "";
        break;
      default:
        return;
    }
    const [, ...points] = command;
    for (const [x, y] of points) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    }
    commands.push(command);
  }
  return commands;
}

// A closed contour that goes up once and down once crosses each horizontal
// scanline at most twice. Its winding is therefore 0 or ±1 under either rule.
// Including Bézier controls makes this a conservative test for curves too.
function windingIndependent(commands: PathCommand[]): boolean {
  const ys: number[] = [];
  for (const [i, [verb, ...points]] of commands.entries()) {
    if (verb === "M" && i !== 0) return false;
    if (verb === "Z" && i !== commands.length - 1) return false;
    for (const [, y] of points) {
      if (y !== ys[ys.length - 1]) ys.push(y);
    }
  }
  if (ys[0] === ys[ys.length - 1]) ys.pop();
  return (
    ys.filter(
      (y, i) =>
        y > ys[i === 0 ? ys.length - 1 : i - 1] && y > ys[(i + 1) % ys.length],
    ).length === 1
  );
}

function pathBounds(commands: PathCommand[]) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const [, ...points] of commands) {
    for (const [x, y] of points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { left, right, top, bottom };
}

function parseOutline(
  node: NormalizedNode,
  paths: VectorPaths | undefined,
): ShapeOutline | undefined {
  if (!paths?.length) return;
  const winding = paths[0].windingRule;
  const mixed = paths.some((path) => path.windingRule !== winding);
  const commands: PathCommand[] = [];
  const bounds: ReturnType<typeof pathBounds>[] = [];
  let requiredRule: WindingRule | undefined;
  for (const path of paths) {
    const part = parsePath(node, path.data);
    if (!part) return;
    if (mixed) {
      // All targets use one fill rule per outline. Never merge strokes with
      // fills, intersecting regions or contours that need incompatible rules.
      if (path.windingRule === "NONE") return;
      const box = pathBounds(part);
      if (
        bounds.some(
          (b) =>
            b.left <= box.right &&
            box.left <= b.right &&
            b.top <= box.bottom &&
            box.top <= b.bottom,
        )
      )
        return;
      bounds.push(box);
      if (!windingIndependent(part)) {
        if (requiredRule && requiredRule !== path.windingRule) return;
        requiredRule = path.windingRule;
      }
    }
    for (const command of part) commands.push(command);
  }
  return {
    commands,
    evenOdd: (requiredRule ?? winding) === "EVENODD",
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
