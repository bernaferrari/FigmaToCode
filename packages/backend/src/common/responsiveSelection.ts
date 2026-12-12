import type { NormalizedNode } from "../normalizedNode";
import { getVisibleNodes } from "./nodeVisibility";

export function responsiveSelection(nodes: readonly NormalizedNode[]) {
  const visible = getVisibleNodes(nodes);
  if (visible.length < 2) return;
  const variants: { node: NormalizedNode; width: number }[] = [];
  const widths = new Set<number>();
  let name: string | undefined;
  for (const node of visible) {
    // Empty frames are normalized into rectangles by the document reader.
    if (
      node.type !== "FRAME" &&
      node.type !== "COMPONENT" &&
      node.type !== "INSTANCE" &&
      node.type !== "RECTANGLE"
    )
      return;
    const match = /^(.+?)\s+@\s*(\d{1,5})(?:px)?$/.exec(node.name);
    if (!match || (name !== undefined && name !== match[1])) return;
    const width = Number(match[2]);
    if (widths.has(width)) return;
    name = match[1];
    widths.add(width);
    variants.push({ node, width });
  }
  return {
    name: name ?? "",
    variants: variants.sort((a, b) => a.width - b.width),
  };
}

export function responsiveVariant(node: NormalizedNode): NormalizedNode {
  return { ...node, layoutSizingHorizontal: "FILL", isResponsiveVariant: true };
}

export async function renderResponsiveWebSelection(
  selection: NonNullable<ReturnType<typeof responsiveSelection>>,
  render: (node: NormalizedNode) => Promise<string>,
) {
  const { variants } = selection;
  const id =
    "figma-" +
    Array.from(variants[0].node.id, (char) =>
      char.codePointAt(0)?.toString(16),
    ).join("-") +
    "-" +
    variants.map(({ width }) => width).join("-");
  const root = `[data-figma-responsive="${id}"]`;
  const item = `${root} > [data-figma-breakpoint]`;
  const variant = (width: number) =>
    `${root} > [data-figma-breakpoint="${width}"]`;
  const views = await Promise.all(
    variants.map(
      async ({ node, width }) =>
        `<div data-figma-breakpoint="${width}">${await render(responsiveVariant(node))}</div>`,
    ),
  );
  const css = [
    `${root} { container: ${id} / inline-size; width: 100%; min-width: 0; }`,
    `${item} { display: none; }`,
    `${item} > :first-child { box-sizing: border-box; }`,
    `${variant(variants[0].width)} { display: block; }`,
    ...variants
      .slice(1)
      .map(
        ({ width }, index) =>
          `@container ${id} (min-width: ${width}px) {\n  ${variant(variants[index].width)} { display: none; }\n  ${variant(width)} { display: block; }\n}`,
      ),
  ].join("\n");
  return {
    markup: `<div data-figma-responsive="${id}">\n${views.join("\n")}\n</div>`,
    css,
  };
}

export function responsiveStyleElement(css: string, jsx: boolean): string {
  return jsx
    ? `<style>{${JSON.stringify(css)}}</style>`
    : `<style>\n${css}\n</style>`;
}
