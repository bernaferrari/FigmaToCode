// Include both the layer and the rendered contents so different renderings
// of the same layer can appear together in a responsive export.
export function svgDefinitionId(
  kind: string,
  layerId: string,
  contents: string,
) {
  let hash = 2166136261;
  for (let i = 0; i < contents.length; i++)
    hash = Math.imul(hash ^ contents.charCodeAt(i), 16777619);
  const layer = [...layerId]
    .map((char) => char.codePointAt(0)?.toString(16))
    .join("-");
  return `figma-${kind}-${layer}-${(hash >>> 0).toString(36)}`;
}
