export async function getExportNode(id: string) {
  const node = await figma.getNodeByIdAsync(id);
  if (!node || !("exportAsync" in node) || node.type === "PAGE") {
    throw new Error(`Layer ${id} is no longer available for export.`);
  }
  return node;
}
