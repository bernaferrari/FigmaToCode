import type { NormalizedNode } from "../normalizedNode";
import { getExportNode } from "../common/exportAsyncProxy";

export const renderAndAttachSVG = async (node: NormalizedNode) => {
  if (node.canBeFlattened) {
    if (node.svg) {
      return node;
    }

    try {
      const liveNode = await getExportNode(node.id);
      node.svg = await liveNode.exportAsync({ format: "SVG_STRING" });
    } catch (error) {
      console.error(`Error rendering SVG for ${node.type}:${node.id}`);
      console.error(error);
    }
  }
  return node;
};
