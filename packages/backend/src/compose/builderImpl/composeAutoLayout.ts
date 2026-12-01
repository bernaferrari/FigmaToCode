import type { NormalizedAutoLayout } from "../../normalizedNode";

function arrangement(
  horizontal: boolean,
  align: NormalizedAutoLayout["primaryAxisAlignItems"] | "BASELINE",
  gap: number,
): string {
  if (align === "SPACE_BETWEEN") return "Arrangement.SpaceBetween";
  if (align === "SPACE_EVENLY") return "Arrangement.SpaceEvenly";
  if (align === "SPACE_AROUND") return "Arrangement.SpaceAround";

  const end = align === "MAX";
  const edge = horizontal ? (end ? "End" : "Start") : end ? "Bottom" : "Top";
  if (!gap) return `Arrangement.${align === "CENTER" ? "Center" : edge}`;
  const alignment =
    align === "CENTER"
      ? horizontal
        ? "CenterHorizontally"
        : "CenterVertically"
      : edge;
  return `Arrangement.spacedBy(${gap}.dp, Alignment.${alignment})`;
}

export const getMainAxisAlignment = (node: NormalizedAutoLayout): string =>
  arrangement(
    node.layoutMode === "HORIZONTAL",
    node.primaryAxisAlignItems,
    node.itemSpacing,
  );

export const getCrossAxisAlignment = (node: NormalizedAutoLayout): string => {
  const row = node.layoutMode === "HORIZONTAL";
  switch (node.counterAxisAlignItems) {
    case "CENTER":
      return row
        ? "Alignment.CenterVertically"
        : "Alignment.CenterHorizontally";
    case "MAX":
      return row ? "Alignment.Bottom" : "Alignment.End";
    default:
      return row ? "Alignment.Top" : "Alignment.Start";
  }
};

export const getWrapRunAlignment = (node: NormalizedAutoLayout): string =>
  arrangement(
    node.layoutMode === "VERTICAL",
    node.counterAxisAlignContent === "SPACE_BETWEEN"
      ? "SPACE_BETWEEN"
      : node.counterAxisAlignItems,
    node.counterAxisSpacing ?? node.itemSpacing,
  );
