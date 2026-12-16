import { isReflected } from "../common/commonPosition";
import {
  normalizeLayer,
  type ExportedLayer,
  type ParentLayer,
} from "./pluginLayer";
import { applyChildLayout } from "./jsonNodeConversion";
import { maxSelectionLayers } from "../common/selectionSize";
import type { NormalizedNode, NormalizedTextSegment } from "../normalizedNode";

type Style = Partial<
  Pick<
    NormalizedTextSegment,
    | "fontSize"
    | "fontWeight"
    | "textCase"
    | "textDecoration"
    | "hyperlink"
    | "fills"
    | "paragraphSpacing"
    | "paragraphIndent"
    | "openTypeFeatures"
  >
> & {
  fontFamily?: string;
  fontStyle?: string;
  italic?: boolean;
  letterSpacing?: number;
  lineHeightUnit?: string;
  lineHeightPx?: number;
  lineHeightPercentFontSize?: number;
};
type Layer = ExportedLayer & {
  gridColumnsSizing?: string;
  gridRowsSizing?: string;
  gridColumnCount?: number;
  gridRowCount?: number;
  gridRowGap?: number;
  gridColumnGap?: number;
  pointCount?: number;
  size?: Vector;
  relativeTransform?: Transform;
  strokeGeometry?: { path: string; windingRule: WindingRule }[];
  characters?: string;
  style?: Style;
  characterStyleOverrides?: number[];
  styleOverrideTable?: Record<string, Style>;
  strokeDashes?: number[];
  fillGeometry?: { path: string; windingRule: WindingRule }[];
  componentId?: string;
  itemSpacing?: number;
  paddingLeft?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
};

function segments(raw: Layer, name: string) {
  const text = raw.characters ?? "";
  if (typeof text !== "string") throw Error("Invalid text layer");
  const ids = raw.characterStyleOverrides ?? [];
  const baseName = name.replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase() + "_span";
  const runs: NormalizedTextSegment[] = [];
  for (let start = 0; start < text.length;) {
    if (runs.length >= 4000) throw Error("Too many text styles in one layer");
    let end = start + 1;
    while (end < text.length && (ids[end] ?? 0) === (ids[start] ?? 0)) end++;
    const style = { ...raw.style, ...raw.styleOverrideTable?.[ids[start]] };
    const weight = style.fontWeight ?? 400;
    runs.push({
      start,
      end,
      characters: text.slice(start, end),
      uniqueId: baseName,
      fontName: {
        family: style.fontFamily ?? "Inter",
        style:
          style.fontStyle ??
          (weight >= 700 ? "Bold" : "Regular") +
            (style.italic ? " Italic" : ""),
      },
      fontWeight: weight,
      fontSize: style.fontSize ?? 16,
      fills: (style.fills ?? raw.fills ?? []).filter(
        (p) => p.visible !== false,
      ),
      textCase: style.textCase ?? "ORIGINAL",
      textDecoration: style.textDecoration ?? "NONE",
      letterSpacing: { unit: "PIXELS", value: style.letterSpacing ?? 0 },
      lineHeight:
        style.lineHeightUnit === "FONT_SIZE_%" &&
        style.lineHeightPercentFontSize != null
          ? { unit: "PERCENT", value: style.lineHeightPercentFontSize }
          : style.lineHeightUnit === "PIXELS" && style.lineHeightPx != null
            ? { unit: "PIXELS", value: style.lineHeightPx }
            : { unit: "AUTO" },
      paragraphSpacing: style.paragraphSpacing,
      paragraphIndent: style.paragraphIndent,
      hyperlink: style.hyperlink ?? null,
      indentation: 0,
      listOptions: { type: "NONE" },
      textStyleId: "",
      fillStyleId: "",
      openTypeFeatures: style.openTypeFeatures ?? {},
    });
    start = end;
  }
  if (runs.length > 1)
    runs.forEach(
      (run, i) => (run.uniqueId += "_" + String(i + 1).padStart(2, "0")),
    );
  return runs;
}

function tracks(
  css: string | undefined,
  count: number | undefined,
  warn: () => void,
): GridTrackSize[] {
  const values: GridTrackSize[] = [];
  const tokens =
    css
      ?.replace(/minmax\(0(?:px)?,\s*([\d.]+fr)\)/g, "$1")
      .replace(/repeat\((\d+),\s*([^\s)]+)\)/g, "repeat($1,$2)")
      .trim()
      .split(/\s+/) ?? [];
  for (const token of tokens) {
    const repeat = /^repeat\((\d+),(.+)\)$/.exec(token);
    const size = repeat?.[2] ?? token;
    const n = Number(repeat?.[1] ?? 1);
    if (n + values.length > 1000) throw Error("Grid exceeds 1000 tracks");
    const unit = /^(\d+(?:\.\d+)?)(px|fr)$/.exec(size);
    if (!unit && !["auto", "max-content", "fit-content(100%)"].includes(size))
      warn();
    const track: GridTrackSize = unit
      ? { type: unit[2] === "px" ? "FIXED" : "FLEX", value: Number(unit[1]) }
      : { type: "HUG" };
    for (let i = 0; i < n; i++) values.push(track);
  }
  if (!values.length) {
    warn();
    if (!Number.isInteger(count ?? 1) || (count ?? 1) > 1000)
      throw Error("Invalid grid size");
    return Array.from({ length: count ?? 1 }, () => ({ type: "FLEX" }));
  }
  return values;
}

function roots(input: unknown): unknown[] {
  if (Array.isArray(input)) return input;
  if (
    input &&
    typeof input === "object" &&
    "nodes" in input &&
    input.nodes &&
    typeof input.nodes === "object"
  )
    return Object.values(input.nodes);
  return [input];
}

export function readRest(input: unknown) {
  const names = new Map<string, number>();
  const diagnostics: string[] = [];
  const layers: {
    id: string;
    name: string;
    type: string;
    parentId?: string;
    width: number;
    height: number;
    componentId?: string;
  }[] = [];
  const colors = new Set<string>(),
    spacing = new Set<number>(),
    typography = new Set<string>();
  const assets: { nodeId: string; imageRef: string }[] = [];
  const components = new Map<
    string,
    { componentId: string; name: string; instanceCount: number }
  >();
  let count = 0;
  function visit(
    value: unknown,
    depth: number,
    parent?: ParentLayer,
  ): NormalizedNode[] {
    if (++count > maxSelectionLayers || depth > 100)
      throw Error("Selection exceeds 4,000 layers or 100 levels");
    if (!value || typeof value !== "object") throw Error("Missing Figma node");
    const raw = ("document" in value ? value.document : value) as Layer;
    if (
      !raw ||
      typeof raw.id !== "string" ||
      typeof raw.name !== "string" ||
      typeof raw.type !== "string" ||
      (raw.children !== undefined && !Array.isArray(raw.children))
    )
      throw Error("Expected a Figma REST node with id, name and type");
    if (raw.visible === false || raw.type === "SLICE") return [];
    const box = raw.absoluteBoundingBox;
    if (!box || ![box.width, box.height, box.x, box.y].every(Number.isFinite))
      throw Error(
        raw.id +
          " needs absoluteBoundingBox. Select a frame instead of a page or file.",
      );
    const width = raw.size?.x ?? box.width,
      height = raw.size?.y ?? box.height;
    if (![width, height].every((n) => Number.isFinite(n) && n >= 0))
      throw Error("Invalid size");
    const localAngle = raw.relativeTransform
      ? Math.atan2(raw.relativeTransform[1][0], raw.relativeTransform[0][0])
      : (raw.rotation ?? 0);
    // Compose both axes. A reflected parent reverses the child's rotation.
    const parentFlipped = parent ? isReflected(parent.canvasTransform) : false;
    const localFlipped = raw.relativeTransform
      ? isReflected(raw.relativeTransform)
      : false;
    const angle =
      (parentFlipped ? -localAngle : localAngle) +
      (parent
        ? Math.atan2(parent.canvasTransform[1][0], parent.canvasTransform[0][0])
        : 0);
    const a = Math.cos(angle),
      b = Math.sin(angle);
    const flipped = parentFlipped !== localFlipped;
    const c = flipped ? b : -b,
      d = flipped ? -a : a;
    // REST bounds are axis-aligned. Recover the local origin around the center.
    const absoluteTransform: Transform = [
      [a, c, box.x + (box.width - width * a - height * c) / 2],
      [b, d, box.y + (box.height - width * b - height * d) / 2],
    ];
    if (angle && !raw.size)
      diagnostics.push(
        raw.id + ": Rotated bounds are approximate. Fetch with geometry=paths.",
      );
    if (
      raw.pointCount !== undefined &&
      (!Number.isInteger(raw.pointCount) || raw.pointCount > 1000)
    )
      throw Error("Invalid point count");
    const warnGrid = () => {
      const message =
        raw.id + ": Approximate grid tracks. Check placement against Figma.";
      if (!diagnostics.includes(message)) diagnostics.push(message);
    };
    const grid =
      raw.layoutMode === "GRID"
        ? {
            gridColumnSizes: tracks(
              raw.gridColumnsSizing,
              raw.gridColumnCount,
              warnGrid,
            ),
            gridRowSizes: tracks(
              raw.gridRowsSizing,
              raw.gridRowCount,
              warnGrid,
            ),
            gridColumnGap: raw.gridColumnGap ?? 0,
            gridRowGap: raw.gridRowGap ?? 0,
          }
        : undefined;
    const type = raw.type === "REGULAR_POLYGON" ? "POLYGON" : raw.type;
    const paths = raw.fillGeometry?.map((g) => ({
      data: g.path,
      windingRule: g.windingRule,
    }));
    const strokeGeometry = raw.strokeGeometry?.map((g) => ({
      data: g.path,
      windingRule: g.windingRule,
    }));
    // Only the scalar geometry fields of the live node are read by normalizeLayer.
    const geometry = {
      gridColumnSpan: 1,
      gridRowSpan: 1,
      gridChildHorizontalAlign: "AUTO",
      gridChildVerticalAlign: "AUTO",
      ...raw,
      ...grid,
      type,
      width,
      height,
      absoluteTransform,
      dashPattern: raw.strokeDashes ?? [],
      vectorPaths: paths ?? [],
      fillGeometry: paths ?? [],
      strokeGeometry,
    } as unknown as SceneNode;
    const pair = normalizeLayer(
      {
        ...raw,
        type,
        rotation: localAngle,
        style: raw.type === "TEXT" ? raw.style : undefined,
      },
      geometry,
      names,
      parent,
    );
    const node = pair.node;
    if (paths?.length) node.fillGeometry = paths;
    if (strokeGeometry?.length) node.strokeGeometry = strokeGeometry;
    delete node.svg;
    if (!grid) delete node.grid;
    if (!parent?.node.grid) delete node.gridCell;
    delete node.base64;
    node.canBeFlattened = false;
    if (raw.type === "INSTANCE" && typeof raw.componentId === "string") {
      const entry = components.get(raw.componentId) ?? {
        componentId: raw.componentId,
        name: raw.name,
        instanceCount: 0,
      };
      entry.instanceCount++;
      components.set(raw.componentId, entry);
    }
    layers.push({
      id: raw.id,
      name: raw.name,
      type: raw.type,
      parentId: parent?.node.id,
      width,
      height,
      componentId: raw.componentId,
    });
    for (const n of [
      raw.itemSpacing,
      raw.paddingLeft,
      raw.paddingTop,
      raw.paddingRight,
      raw.paddingBottom,
    ])
      if (typeof n === "number" && n > 0) spacing.add(n);
    const paints = [...node.fills, ...node.strokes];
    if (node.type === "TEXT") {
      node.styledTextSegments = segments(raw, node.uniqueName);
      node.textAutoResize ||= "NONE";
      for (const run of node.styledTextSegments) {
        typography.add(
          run.fontName.family + " " + run.fontSize + "px " + run.fontWeight,
        );
        paints.push(...run.fills);
      }
    }
    for (const p of paints) {
      if (p.type === "SOLID")
        colors.add(
          "#" +
            [p.color.r, p.color.g, p.color.b]
              .map((n) =>
                Math.round(n * 255)
                  .toString(16)
                  .padStart(2, "0"),
              )
              .join(""),
        );
      if (p.type === "IMAGE" && typeof p.imageRef === "string")
        assets.push({ nodeId: raw.id, imageRef: p.imageRef });
    }
    if ("children" in node) {
      node.children = (raw.children ?? []).flatMap((child) =>
        visit(child, depth + 1, pair),
      );
      applyChildLayout(node);
    }
    return [node];
  }
  const nodes = roots(input).flatMap((item) => visit(item, 0));
  if (!nodes.length) throw Error("Select at least one visible layer");
  return {
    nodes,
    info: {
      layers,
      components: [...components.values()],
      assets,
      tokens: {
        colors: [...colors],
        spacing: [...spacing].sort((a, b) => a - b),
        typography: [...typography],
      },
      diagnostics,
    },
  };
}
