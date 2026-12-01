import type { TailwindSettings } from "types";
import type { NormalizedAutoLayout } from "../../normalizedNode";
import type { NormalizedNode } from "../../normalizedNode";
import { pxToLayoutSize } from "../conversionTables";

const getFlexDirection = (node: NormalizedAutoLayout): string =>
  node.layoutMode === "HORIZONTAL" ? "" : "flex-col";

const getJustifyContent = (node: NormalizedAutoLayout): string => {
  switch (node.primaryAxisAlignItems) {
    case undefined:
    case "MIN":
      return "justify-start";
    case "CENTER":
      return "justify-center";
    case "MAX":
      return "justify-end";
    case "SPACE_AROUND":
      return "justify-around";
    case "SPACE_EVENLY":
      return "justify-evenly";
    case "SPACE_BETWEEN":
      return "justify-between";
  }
};

const getAlignItems = (node: NormalizedAutoLayout): string => {
  switch (node.counterAxisAlignItems) {
    case undefined:
    case "MIN":
      return "items-start";
    case "CENTER":
      return "items-center";
    case "MAX":
      return "items-end";
    case "BASELINE":
      return "items-baseline";
  }
};

const getGap = (
  settings: TailwindSettings,
  node: NormalizedAutoLayout,
): string =>
  node.itemSpacing > 0 && !node.primaryAxisAlignItems?.startsWith("SPACE_")
    ? `gap-${pxToLayoutSize(settings, node.itemSpacing)}`
    : "";

const getFlexWrap = (node: NormalizedAutoLayout): string =>
  node.layoutWrap === "WRAP" ? "flex-wrap" : "";

const getAlignContent = (node: NormalizedAutoLayout): string => {
  if (node.layoutWrap !== "WRAP") return "";

  if (node.counterAxisAlignContent === "SPACE_BETWEEN")
    return "content-between";

  switch (node.counterAxisAlignItems) {
    case undefined:
    case "MIN":
      return "content-start";
    case "CENTER":
      return "content-center";
    case "MAX":
      return "content-end";
    case "BASELINE":
      return "content-baseline";
    default:
      return "content-normal";
  }
};

const getFlex = (
  node: NormalizedNode,
  autoLayout: NormalizedAutoLayout,
): string =>
  node.parent &&
  "layoutMode" in node.parent &&
  node.parent.layoutMode === autoLayout.layoutMode
    ? "flex"
    : "inline-flex";

export const tailwindAutoLayoutProps = (
  settings: TailwindSettings,
  node: NormalizedNode,
  autoLayout: NormalizedAutoLayout,
): string => {
  const classes = [
    getFlex(node, autoLayout),
    getFlexDirection(autoLayout),
    getJustifyContent(autoLayout),
    getAlignItems(autoLayout),
    getGap(settings, autoLayout),
    autoLayout.layoutWrap === "WRAP" && autoLayout.counterAxisSpacing != null
      ? `gap-${autoLayout.layoutMode === "HORIZONTAL" ? "y" : "x"}-${pxToLayoutSize(settings, Math.max(0, autoLayout.counterAxisSpacing))}`
      : "",
    getFlexWrap(autoLayout),
    getAlignContent(autoLayout),
  ].filter(Boolean);

  return classes.join(" ");
};
