export const maxSelectionLayers = 4000;

export function selectionLayerCount(
  selection: readonly SceneNode[],
  visit?: (node: SceneNode) => void,
) {
  if (selection.length > maxSelectionLayers) return maxSelectionLayers + 1;
  const pending = [...selection];
  let count = 0;
  while (pending.length > 0) {
    const node = pending.pop()!;
    visit?.(node);
    count++;
    const children = "children" in node ? node.children : [];
    if (count + pending.length + children.length > maxSelectionLayers)
      return maxSelectionLayers + 1;
    for (const child of children) pending.push(child);
  }
  return count;
}

export function assertSelectionSize(selection: readonly SceneNode[]) {
  if (selectionLayerCount(selection) > maxSelectionLayers)
    throw new Error(
      "The selection exceeds the 4,000-layer limit. Select a smaller frame.",
    );
}
