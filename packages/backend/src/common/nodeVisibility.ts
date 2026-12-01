import type { NormalizedNode } from "../normalizedNode";
export const getVisibleNodes = (nodes: readonly NormalizedNode[]) =>
  nodes.filter((d) => d.visible ?? true);
