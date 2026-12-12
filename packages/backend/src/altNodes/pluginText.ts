import type { NormalizedTextSegment } from "../normalizedNode";
import {
  processColorVariables,
  type VariableNames,
} from "./pluginColorVariables";
import { toExportPaint } from "./pluginPaint";

export function readTextSegments(
  node: TextNode,
  uniqueName: string,
  names?: VariableNames,
): Promise<NormalizedTextSegment[]> {
  const styledTextSegments = node.getStyledTextSegments([
    "fontName",
    "fills",
    "fontSize",
    "fontWeight",
    "hyperlink",
    "indentation",
    "letterSpacing",
    "lineHeight",
    "listOptions",
    "listSpacing",
    "paragraphIndent",
    "paragraphSpacing",
    "textWrapStyle",
    "textCase",
    "textDecoration",
    "textStyleId",
    "fillStyleId",
    "openTypeFeatures",
  ]);

  const baseName = uniqueName.replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase();
  return Promise.all(
    styledTextSegments.map(async (segment, index) => {
      const fills = segment.fills
        .filter((paint) => paint.visible !== false)
        .map(toExportPaint)
        .filter((fill) => fill !== undefined);
      if (names)
        await Promise.all(
          fills.map((fill) => processColorVariables(fill, names)),
        );
      const suffix =
        styledTextSegments.length === 1
          ? ""
          : "_" + String(index + 1).padStart(2, "0");
      return { ...segment, fills, uniqueId: baseName + "_span" + suffix };
    }),
  );
}
