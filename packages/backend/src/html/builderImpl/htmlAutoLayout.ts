import type { NormalizedAutoLayout } from "../../normalizedNode";
import type { NormalizedNode } from "../../normalizedNode";
import { HTMLSettings } from "types";
import { formatMultipleJSXArray } from "../../common/parseJSX";

const getFlexDirection = (node: NormalizedAutoLayout): string =>
  node.layoutMode === "HORIZONTAL" ? "" : "column";

const getJustifyContent = (node: NormalizedAutoLayout): string => {
  switch (node.primaryAxisAlignItems) {
    case undefined:
    case "MIN":
      return "flex-start";
    case "CENTER":
      return "center";
    case "MAX":
      return "flex-end";
    case "SPACE_AROUND":
      return "space-around";
    case "SPACE_EVENLY":
      return "space-evenly";
    case "SPACE_BETWEEN":
      return "space-between";
  }
};

const getAlignItems = (node: NormalizedAutoLayout): string => {
  switch (node.counterAxisAlignItems) {
    case undefined:
    case "MIN":
      return "flex-start";
    case "CENTER":
      return "center";
    case "MAX":
      return "flex-end";
    case "BASELINE":
      return "baseline";
  }
};

const getGap = (node: NormalizedAutoLayout): string | number =>
  node.itemSpacing > 0 && !node.primaryAxisAlignItems?.startsWith("SPACE_")
    ? node.itemSpacing
    : "";

const getFlexWrap = (node: NormalizedAutoLayout): string =>
  node.layoutWrap === "WRAP" ? "wrap" : "";

const getAlignContent = (node: NormalizedAutoLayout): string => {
  if (node.layoutWrap !== "WRAP") return "";

  if (node.counterAxisAlignContent === "SPACE_BETWEEN") return "space-between";

  switch (node.counterAxisAlignItems) {
    case undefined:
    case "MIN":
      return "flex-start";
    case "CENTER":
      return "center";
    case "MAX":
      return "flex-end";
    case "BASELINE":
      return "baseline";
    default:
      return "normal";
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

export const htmlAutoLayoutProps = (
  node: NormalizedNode & NormalizedAutoLayout,
  settings: HTMLSettings,
): string[] =>
  formatMultipleJSXArray(
    {
      "flex-direction": getFlexDirection(node),
      "justify-content": getJustifyContent(node),
      "align-items": getAlignItems(node),
      gap: getGap(node),
      ...(node.layoutWrap === "WRAP" && node.counterAxisSpacing != null
        ? {
            [node.layoutMode === "HORIZONTAL" ? "row-gap" : "column-gap"]:
              Math.max(0, node.counterAxisSpacing),
          }
        : {}),
      display: getFlex(node, node),
      "flex-wrap": getFlexWrap(node),
      "align-content": getAlignContent(node),
    },
    settings.htmlGenerationMode === "jsx",
  );
