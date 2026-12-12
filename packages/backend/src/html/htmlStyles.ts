import type { PluginSettings } from "types";
import type { NormalizedNode } from "../normalizedNode";
// CSS Collection for external stylesheet or styled-components
export interface CSSCollection {
  [className: string]: {
    styles: string[];
    nodeType?: string;
    element?: string; // Base HTML element to use
    componentName: string; // Required for type safety, only used in styled-components mode
  };
}

export interface HtmlRenderContext extends PluginSettings {
  preview: boolean;
  previewImage?: (node: NormalizedNode) => Promise<string | undefined>;
  reportWarning?: (message: string) => void;
  linkTargets: ReadonlySet<string>;
  cssCollection: CSSCollection;
  classNameCounters: Map<string, number>;
  componentNameCounters: Map<string, number>;
  segments: { styles: string[]; text: string }[];
}

// Generate a class name - prefer direct uniqueId, but fall back to counter-based if needed
export function generateUniqueClassName(
  classNameCounters: Map<string, number>,
  prefix: string,
): string {
  // Sanitize the prefix to ensure valid CSS class
  const sanitizedPrefix =
    prefix.replace(/[^a-zA-Z0-9_-]/g, "").replace(/^[0-9_-]/, "f") || // Ensure it doesn't start with a number or special char
    "figma";

  return allocateName(classNameCounters, sanitizedPrefix);
}

// Reserve the final spelling too: a layer can itself be called "title_01".
function allocateName(names: Map<string, number>, base: string): string {
  let count = names.get(base) ?? 0;
  let name = base;
  while (names.has(name)) {
    name = `${base}_${String(++count).padStart(2, "0")}`;
  }
  names.set(name, 0);
  if (count) names.set(base, count);
  return name;
}

// Convert styles to CSS format
export function stylesToCSS(styles: string[], isJSX: boolean): string[] {
  return styles
    .map((style) => {
      // Skip empty styles
      if (!style.trim()) return "";

      // Handle JSX format if needed
      if (isJSX) {
        return style.replace(/^([a-zA-Z0-9]+):/, (match, prop) => {
          // Convert camelCase to kebab-case for CSS
          return (
            prop
              .replace(/([a-z0-9]|(?=[A-Z]))([A-Z])/g, "$1-$2")
              .toLowerCase() + ":"
          );
        });
      }
      return style;
    })
    .filter(Boolean); // Remove empty entries
}

// Get proper component name from node info
export function getComponentName(
  names: Map<string, number>,
  nodeName: string | undefined,
  className: string,
  nodeType: string,
): string {
  const base =
    (nodeName || className || nodeType).replace(/[^a-zA-Z0-9]/g, "") ||
    nodeType;
  const capitalized = base.charAt(0).toUpperCase() + base.slice(1);
  return allocateName(names, "Styled" + capitalized);
}

// Get the collected CSS as a string with improved formatting
export function getCollectedCSS(cssCollection: CSSCollection): string {
  if (Object.keys(cssCollection).length === 0) {
    return "";
  }

  return Object.entries(cssCollection)
    .map(([className, { styles }]) => {
      if (!styles.length) return "";
      return `.${className} {\n  ${styles.join(";\n  ")}${styles.length ? ";" : ""}\n}`;
    })
    .filter(Boolean)
    .join("\n\n");
}

// Generate styled-components with improved naming and formatting
export function generateStyledComponents(cssCollection: CSSCollection): string {
  const components: string[] = [];

  Object.entries(cssCollection).forEach(
    ([, { styles, componentName, element, nodeType }]) => {
      // Skip if no styles
      if (!styles.length) return;

      // Determine base HTML element - defaults to div
      const baseElement = element || (nodeType === "TEXT" ? "p" : "div");

      // Preserve CSS escapes and literal template characters through JS parsing.
      const css = styles
        .join(";\n  ")
        .replace(/[\\`]|\$\{/g, (value) => "\\" + value);
      const styledComponent = `const ${componentName} = styled.${baseElement}\`
  ${css};
\`;`;

      components.push(styledComponent);
    },
  );

  if (components.length === 0) {
    return "";
  }

  return `${components.join("\n\n")}`;
}

// Get a valid React component name from a layer name
export function getReactComponentName(name: string | undefined): string {
  // Default name if nothing valid is provided
  if (!name || name.trim() === "") {
    return "App";
  }

  // Convert to PascalCase
  let componentName = name
    .replace(/[^a-zA-Z0-9_]/g, " ") // Replace non-alphanumeric chars with spaces
    .split(/\s+/) // Split by spaces
    .map((part) =>
      part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : "",
    )
    .join("");

  // Ensure it starts with uppercase letter (React component convention)
  componentName =
    componentName.charAt(0).toUpperCase() + componentName.slice(1);

  // Ensure it's a valid identifier - if it starts with a number, prefix with 'Component'
  if (/^[0-9]/.test(componentName)) {
    componentName = "Component" + componentName;
  }

  // If we ended up with nothing valid, use the default
  if (componentName === "React") return "ReactComponent";
  return componentName || "App";
}
