import type { NormalizedNode } from "../../normalizedNode";
import { htmlColor } from "./htmlColor";

export const visibleBoxShadows = (node: NormalizedNode) =>
  (node.effects ?? []).filter(
    (effect): effect is DropShadowEffect | InnerShadowEffect =>
      effect.visible !== false &&
      (effect.type === "DROP_SHADOW" || effect.type === "INNER_SHADOW"),
  );

export function cssBoxShadow(
  effect: DropShadowEffect | InnerShadowEffect,
): string {
  const inset = effect.type === "INNER_SHADOW" ? "inset " : "";
  const spread = effect.spread ? ` ${effect.spread}px` : "";
  const color = htmlColor(effect.color, effect.color.a);
  return `${inset}${effect.offset.x}px ${effect.offset.y}px ${effect.radius}px${spread} ${color}`;
}

export const htmlShadow = (node: NormalizedNode) =>
  visibleBoxShadows(node).map(cssBoxShadow).join(", ");
