import { encode } from "html-entities";
import type { NormalizedNode } from "../normalizedNode";

export const getClassLabel = (isJSX: boolean = false) =>
  isJSX ? "className" : "class";

export const joinStyles = (styles: string[], isJSX: boolean) =>
  styles.map((s) => s.trim()).join(isJSX ? ", " : "; ");

export const formatStyleAttribute = (
  styles: string[],
  isJSX: boolean,
): string => {
  const trimmedStyles = joinStyles(styles, isJSX);

  if (trimmedStyles === "") return "";

  return ` style=${isJSX ? `{{${trimmedStyles}}}` : `"${encode(trimmedStyles)}"`}`;
};

// Svelte parses braces even inside quoted attributes. Entity references
// preserve the literal value in Svelte, JSX and plain HTML alike.
const attributeValue = (value: string) =>
  encode(value).replaceAll("{", "&#123;").replaceAll("}", "&#125;");

export function formatLayerAttributes(
  node: NormalizedNode,
  data: ReadonlyMap<string, string | undefined>,
  twig = false,
): string {
  const used = new Set<string>();
  const attributes: string[] = [];
  function add(base: string, value?: string | boolean) {
    let name = base;
    // Distinct Figma properties can normalize to the same name or collide
    // with generated metadata such as data-layer.
    for (let i = 2; used.has(name); i++) name = `${base}-${i}`;
    used.add(name);
    const prefix = twig && typeof value === "boolean" ? ":" : "";
    const literal =
      value === undefined ? "" : `="${attributeValue(String(value))}"`;
    attributes.push(` ${prefix}${name}${literal}`);
  }

  for (const [label, value] of data) add(`data-${label}`, value);
  if ("componentProperties" in node && node.componentProperties) {
    const props = node.componentProperties;
    for (const key of Object.keys(props).sort()) {
      const { type, value } = props[key];
      if (
        type !== "VARIANT" &&
        type !== "BOOLEAN" &&
        !(twig && type === "TEXT")
      )
        continue;
      const label = key.split("#")[0].toLowerCase();
      if (twig && /^[._]/.test(label)) continue;
      const name = label.replace(/[^a-z0-9_-]+/g, "-") || "property";
      add(
        twig ? name : `data-${name}`,
        typeof value === "boolean" ? value : String(value),
      );
    }
  }
  return attributes.join("");
}

export const formatClassAttribute = (
  classes: string[],
  isJSX: boolean,
): string =>
  classes.length === 0
    ? ""
    : ` ${getClassLabel(isJSX)}="${classes.join(" ").replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`;
