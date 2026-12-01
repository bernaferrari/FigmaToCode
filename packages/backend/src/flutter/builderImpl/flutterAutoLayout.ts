import type { NormalizedAutoLayout } from "../../normalizedNode";
export const getMainAxisAlignment = (node: NormalizedAutoLayout): string => {
  switch (node.primaryAxisAlignItems) {
    case undefined:
    case "MIN":
      return "MainAxisAlignment.start";
    case "CENTER":
      return "MainAxisAlignment.center";
    case "MAX":
      return "MainAxisAlignment.end";
    case "SPACE_BETWEEN":
      return "MainAxisAlignment.spaceBetween";
    case "SPACE_EVENLY":
      return "MainAxisAlignment.spaceEvenly";
    case "SPACE_AROUND":
      return "MainAxisAlignment.spaceAround";
  }
};

export const getCrossAxisAlignment = (node: NormalizedAutoLayout): string => {
  switch (node.counterAxisAlignItems) {
    case undefined:
    case "MIN":
      return "CrossAxisAlignment.start";
    case "CENTER":
      return "CrossAxisAlignment.center";
    case "MAX":
      return "CrossAxisAlignment.end";
    case "BASELINE":
      return "CrossAxisAlignment.baseline";
  }
};

export const getWrapAlignment = (node: NormalizedAutoLayout): string => {
  switch (node.primaryAxisAlignItems) {
    case undefined:
    case "MIN":
      return "WrapAlignment.start";
    case "CENTER":
      return "WrapAlignment.center";
    case "MAX":
      return "WrapAlignment.end";
    case "SPACE_BETWEEN":
      return "WrapAlignment.spaceBetween";
    case "SPACE_EVENLY":
      return "WrapAlignment.spaceEvenly";
    case "SPACE_AROUND":
      return "WrapAlignment.spaceAround";
  }
};

export const getWrapRunAlignment = (node: NormalizedAutoLayout): string => {
  if (node.counterAxisAlignContent == "SPACE_BETWEEN") {
    return "WrapAlignment.spaceBetween";
  }
  switch (node.counterAxisAlignItems) {
    case undefined:
    case "MIN":
      return "WrapAlignment.start";
    case "CENTER":
    case "BASELINE":
      return "WrapAlignment.center";
    case "MAX":
      return "WrapAlignment.end";
  }
};

export function getWrapCrossAxisAlignment(node: NormalizedAutoLayout): string {
  switch (node.counterAxisAlignItems) {
    case "CENTER":
      return "WrapCrossAlignment.center";
    case "MAX":
      return "WrapCrossAlignment.end";
    default:
      return "WrapCrossAlignment.start";
  }
}
