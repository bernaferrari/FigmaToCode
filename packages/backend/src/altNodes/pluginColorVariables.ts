import type { Paint } from "../api_types";
import type { NormalizedNode } from "../normalizedNode";
// A removed or inaccessible library binding must not discard the resolved paint.
async function variableToColorName(id: string) {
  try {
    const variable = await figma.variables.getVariableByIdAsync(id);
    return (
      variable?.name
        .replace(/[^\p{L}\p{N}_-]+/gu, "-")
        .replace(/^-+|-+$/g, "") ?? ""
    );
  } catch {
    return "";
  }
}

export type VariableNames = Map<string, Promise<string>>;

function variableName(id: string, names: VariableNames) {
  let name = names.get(id);
  if (!name) {
    name = variableToColorName(id);
    names.set(id, name);
  }
  return name;
}

async function resolveBoundColor(
  value: { boundVariables?: { color?: { id: string } } },
  names: VariableNames,
) {
  const id = value.boundVariables?.color?.id;
  if (!id) return;
  const name = await variableName(id, names);
  if (name) Object.assign(value, { variableColorName: name });
}

export async function processColorVariables(
  paint: Paint,
  names: VariableNames = new Map(),
) {
  if ("gradientStops" in paint) {
    await Promise.all(
      paint.gradientStops.map((stop) => resolveBoundColor(stop, names)),
    );
  } else if (paint.type === "SOLID") {
    await resolveBoundColor(paint, names);
  }
}

export async function resolveLayerColorVariables(
  node: NormalizedNode,
  names: VariableNames,
) {
  await Promise.all([
    ...node.fills.map((paint) => processColorVariables(paint, names)),
    ...node.strokes.map((paint) => processColorVariables(paint, names)),
    ...node.effects
      .filter(
        (effect) =>
          effect.type === "DROP_SHADOW" || effect.type === "INNER_SHADOW",
      )
      .map((effect) => resolveBoundColor(effect, names)),
  ]);
}

export function collectNodeColorVariables(node: NormalizedNode) {
  const mappings: NonNullable<NormalizedNode["colorVariableMappings"]> =
    new Map();
  function visit(layer: NormalizedNode) {
    for (const paint of [...layer.fills, ...layer.strokes]) {
      if (
        paint.type !== "SOLID" ||
        !paint.boundVariables?.color ||
        !("variableColorName" in paint) ||
        typeof paint.variableColorName !== "string" ||
        !paint.variableColorName
      )
        continue;
      const alias = paint.boundVariables.color;
      const name =
        "name" in alias && typeof alias.name === "string" && alias.name
          ? alias.name
          : paint.variableColorName;
      const info = {
        variableId: alias.id,
        variableName: name.replace(/[^a-zA-Z0-9_-]/g, "-"),
      };
      const { r, g, b } = paint.color;
      const rgb = [r, g, b].map((channel) => Math.round(channel * 255));
      const hex = rgb
        .map((channel) => channel.toString(16).padStart(2, "0"))
        .join("");
      mappings.set(`#${hex}`, info);
      if (hex === "ffffff" || hex === "000000") {
        mappings.set(hex === "ffffff" ? "white" : "black", info);
        mappings.set(`rgb(${rgb.join(",")})`, info);
      }
    }
    if ("children" in layer) layer.children.forEach(visit);
  }
  visit(node);
  return mappings;
}
