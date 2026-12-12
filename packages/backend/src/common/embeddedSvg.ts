import { DOMParser, Element, XMLSerializer } from "@xmldom/xmldom";
import { possibleStandardNames } from "react-property";
import styleToJS from "style-to-js";
import type { NormalizedNode } from "../normalizedNode";

function jsxElement(element: Element): string {
  const tag = element.localName;
  const props: string[] = [];
  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name;
    const value = attribute.value;
    if (name === "style") {
      props.push(
        `style={${JSON.stringify(styleToJS(value, { reactCompat: true }))}}`,
      );
      continue;
    }
    const property = possibleStandardNames[name.toLowerCase()] ?? name;
    if (/^[a-zA-Z_][\w-]*$/.test(property))
      props.push(`${property}={${JSON.stringify(value)}}`);
  }
  const opening = `<${tag}${props.length ? " " + props.join(" ") : ""}`;
  const children = Array.from(element.childNodes)
    .map((child) => {
      if (child instanceof Element) return jsxElement(child);
      if (child.nodeType === 3 || child.nodeType === 4)
        return `{${JSON.stringify(child.nodeValue ?? "")}}`;
      return "";
    })
    .join("");
  return children ? `${opening}>${children}</${tag}>` : `${opening} />`;
}

type SvgLayer = Pick<
  NormalizedNode,
  "id" | "name" | "svg" | "colorVariableMappings"
>;

function prepareSvg(root: Element, node: SvgLayer): boolean {
  const elements = [root, ...Array.from(root.getElementsByTagName("*"))];
  const keys = new Map<string, string>();
  const prefix = `figma-${Array.from(node.id, (char) => char.codePointAt(0)?.toString(16)).join("-")}-`;
  for (const element of elements) {
    const id = element.getAttribute("id");
    if (id) keys.set(id, prefix + id);
  }

  const localRefs = (value: string) =>
    value.replace(
      /url\(\s*(["']?)#([^\s"'()]+)\1\s*\)/g,
      (match, quote: string, id: string) =>
        keys.has(id) ? `url(${quote}#${keys.get(id)}${quote})` : match,
    );
  const paintNames = new Set([
    "fill",
    "stroke",
    "stop-color",
    "flood-color",
    "lighting-color",
  ]);
  const paint = (value: string) => {
    const variable = node.colorVariableMappings?.get(
      value.trim().toLowerCase(),
    );
    return variable
      ? `var(--${variable.variableName}, ${value.trim()})`
      : value;
  };
  let changed = false;
  for (const element of elements) {
    for (const attribute of Array.from(element.attributes)) {
      const { name, value } = attribute;
      let next = localRefs(value);
      if (name === "id") next = keys.get(value) ?? value;
      if ((name === "href" || name === "xlink:href") && value.startsWith("#")) {
        const id = keys.get(value.slice(1));
        if (id) next = `#${id}`;
      }
      if (name === "aria-labelledby" || name === "aria-describedby")
        next = value.replace(/\S+/g, (id) => keys.get(id) ?? id);
      if (paintNames.has(name)) next = paint(next);
      if (name === "style") {
        next = next.replace(
          /(^|;)(\s*([\w-]+)\s*:\s*)([^;]*)/g,
          (
            match,
            separator: string,
            property: string,
            key: string,
            color: string,
          ) =>
            paintNames.has(key) ? separator + property + paint(color) : match,
        );
      }
      if (next === value) continue;
      element.setAttributeNS(attribute.namespaceURI, name, next);
      changed = true;
    }
    if (element.localName === "style" && element.textContent) {
      const css = localRefs(element.textContent);
      if (css !== element.textContent) {
        element.textContent = css;
        changed = true;
      }
    }
  }
  return changed;
}

export function embeddedSvg(node: SvgLayer, jsx: boolean): string {
  const svg = node.svg;
  if (!svg) return "";
  try {
    const root = new DOMParser().parseFromString(
      svg,
      "image/svg+xml",
    ).documentElement;
    if (root?.localName === "svg") {
      const changed = prepareSvg(root, node);
      return jsx
        ? jsxElement(root)
        : changed
          ? new XMLSerializer().serializeToString(root)
          : svg;
    }
  } catch {
    // The caller can still export the fallback shape.
  }
  return "";
}
