import type { NormalizedAutoLayout } from "../../normalizedNode";

export function composePhysicalAlignment(
  x: "Left" | "Center" | "Right",
  y: "Top" | "Center" | "Bottom",
): string {
  if (x !== "Center") return `AbsoluteAlignment.${y}${x}`;
  return y === "Center" ? "Alignment.Center" : `Alignment.${y}Center`;
}

function arrangement(
  horizontal: boolean,
  align: NormalizedAutoLayout["primaryAxisAlignItems"] | "BASELINE",
  gap: number,
): string {
  const axis = horizontal ? "Arrangement.Absolute" : "Arrangement";
  if (align === "SPACE_BETWEEN") return `${axis}.SpaceBetween`;
  if (align === "SPACE_EVENLY") return `${axis}.SpaceEvenly`;
  if (align === "SPACE_AROUND") return `${axis}.SpaceAround`;

  const end = align === "MAX";
  const edge = horizontal ? (end ? "Right" : "Left") : end ? "Bottom" : "Top";
  if (!gap) return `${axis}.${align === "CENTER" ? "Center" : edge}`;
  const alignment =
    align === "CENTER"
      ? horizontal
        ? "Alignment.CenterHorizontally"
        : "Alignment.CenterVertically"
      : horizontal
        ? `AbsoluteAlignment.${edge}`
        : `Alignment.${edge}`;
  return `${axis}.spacedBy(${gap}.dp, ${alignment})`;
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
      return row ? "Alignment.Bottom" : "AbsoluteAlignment.Right";
    default:
      return row ? "Alignment.Top" : "AbsoluteAlignment.Left";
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
