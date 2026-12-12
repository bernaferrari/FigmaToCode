// A per-download namespace avoids confusing text in the design with references
// emitted by the generator. It is internal to the download and never persisted.
export function newProjectAssetPrefix(): string {
  return `__FIGMA_ASSET_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_`;
}

export function projectImageReference(nodeId: string, prefix: string): string {
  return `${prefix}${encodeURIComponent(nodeId)}__`;
}

export function projectImagePattern(prefix: string): string {
  return `${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(.*?)__`;
}
