import { encode } from "html-entities";
import type { NormalizedNode } from "../normalizedNode";
import { canRenderLayer } from "./layerSupport";
import { webMaskClip } from "./webMasks";

export function designLinkURL(
  link: HyperlinkTarget | null | undefined,
): string | undefined {
  if (link?.type !== "URL") return;
  const value = link.value.trim();
  return /^(https?:\/\/|mailto:|tel:)/i.test(value) ? value : undefined;
}

export function webLinkTargets(
  nodes: readonly NormalizedNode[],
  embedVectors: boolean,
): Set<string> {
  const ids = new Set<string>();
  const links = new Set<string>();
  const visit = (node: NormalizedNode) => {
    if (
      node.visible === false ||
      !canRenderLayer(node, "HTML", embedVectors) ||
      webMaskClip(node)
    )
      return;
    ids.add(node.id);
    if (embedVectors && node.canBeFlattened) return;
    if (node.type === "TEXT")
      for (const run of node.styledTextSegments ?? []) {
        if (run.hyperlink?.type === "NODE") links.add(run.hyperlink.value);
      }
    if ("children" in node && node.type !== "BOOLEAN_OPERATION")
      node.children.forEach(visit);
  };
  nodes.forEach(visit);
  return new Set([...links].filter((id) => ids.has(id)));
}

export function webAnchorAttribute(
  id: string,
  linkTargets: ReadonlySet<string> | undefined,
): string {
  return linkTargets?.has(id) ? ` id="${encode(`figma-layer-${id}`)}"` : "";
}

export type WebTextRun = {
  content: string;
  target: HyperlinkTarget | null | undefined;
};

export function renderWebTextRuns(
  runs: readonly WebTextRun[],
  linkTargets: ReadonlySet<string>,
  jsx: boolean,
): string {
  const groups: { href?: string; content: string }[] = [];
  for (const { content, target } of runs) {
    const href =
      target?.type === "NODE" && linkTargets.has(target.value)
        ? `#figma-layer-${encodeURIComponent(target.value)}`
        : designLinkURL(target);
    const previous = groups[groups.length - 1];
    if (previous && previous.href === href) previous.content += content;
    else groups.push({ href, content });
  }
  const style = jsx
    ? 'style={{color: "inherit", textDecoration: "inherit"}}'
    : 'style="color: inherit; text-decoration: inherit"';
  return groups
    .map(({ href, content }) =>
      href
        ? `<a href="${encode(href).replaceAll("{", "&#123;").replaceAll("}", "&#125;")}" ${style}>${content}</a>`
        : content,
    )
    .join("");
}
