import type { NormalizedAutoLayout } from "../../normalizedNode";
export const getMainAxisAlignment = (node: NormalizedAutoLayout): string => {
  const row = node.layoutMode === "HORIZONTAL";
  if (node.primaryAxisAlignItems === "SPACE_BETWEEN") {
    return "Arrangement.SpaceBetween";
  }
  if (node.primaryAxisAlignItems === "SPACE_EVENLY")
    return "Arrangement.SpaceEvenly";
  if (node.primaryAxisAlignItems === "SPACE_AROUND")
    return "Arrangement.SpaceAround";
  const center = node.primaryAxisAlignItems === "CENTER";
  const end = node.primaryAxisAlignItems === "MAX";
  const edge = row ? (end ? "End" : "Start") : end ? "Bottom" : "Top";
  if (node.itemSpacing) {
    const alignment = center
      ? row
        ? "CenterHorizontally"
        : "CenterVertically"
      : edge;
    return `Arrangement.spacedBy(${node.itemSpacing}.dp, Alignment.${alignment})`;
  }
  return `Arrangement.${center ? "Center" : edge}`;
};

export const getCrossAxisAlignment = (node: NormalizedAutoLayout): string => {
  // For Row (horizontal layout), cross axis is vertical
  // For Column (vertical layout), cross axis is horizontal
  if (node.layoutMode === "HORIZONTAL") {
    switch (node.counterAxisAlignItems) {
      case undefined:
      case "MIN":
        return "Alignment.Top";
      case "CENTER":
        return "Alignment.CenterVertically";
      case "MAX":
        return "Alignment.Bottom";
      case "BASELINE":
        return "Alignment.CenterVertically"; // Compose doesn't have baseline alignment for Row
      default:
        return "Alignment.Top";
    }
  } else {
    // VERTICAL layout mode
    switch (node.counterAxisAlignItems) {
      case undefined:
      case "MIN":
        return "Alignment.Start";
      case "CENTER":
        return "Alignment.CenterHorizontally";
      case "MAX":
        return "Alignment.End";
      case "BASELINE":
        return "Alignment.CenterHorizontally"; // Baseline not applicable for Column
      default:
        return "Alignment.Start";
    }
  }
};

export const getWrapAlignment = (node: NormalizedAutoLayout): string => {
  switch (node.primaryAxisAlignItems) {
    case undefined:
    case "MIN":
      return "Arrangement.Start";
    case "CENTER":
      return "Arrangement.Center";
    case "MAX":
      return "Arrangement.End";
    case "SPACE_BETWEEN":
      return "Arrangement.SpaceBetween";
    default:
      return "Arrangement.Start";
  }
};

export const getWrapRunAlignment = (node: NormalizedAutoLayout): string => {
  if (node.counterAxisAlignContent === "SPACE_BETWEEN") {
    return "Arrangement.SpaceBetween";
  }

  // For FlowRow/FlowColumn, the cross axis alignment depends on layout mode
  if (node.layoutMode === "HORIZONTAL") {
    // FlowRow - vertical alignment
    switch (node.counterAxisAlignItems) {
      case undefined:
      case "MIN":
        return "Arrangement.Top";
      case "CENTER":
      case "BASELINE":
        return "Arrangement.Center";
      case "MAX":
        return "Arrangement.Bottom";
      default:
        return "Arrangement.Top";
    }
  } else {
    // FlowColumn - horizontal alignment
    switch (node.counterAxisAlignItems) {
      case undefined:
      case "MIN":
        return "Arrangement.Start";
      case "CENTER":
      case "BASELINE":
        return "Arrangement.Center";
      case "MAX":
        return "Arrangement.End";
      default:
        return "Arrangement.Start";
    }
  }
};
