export const encodeText = (text: string): Uint8Array => {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text);
  }

  const utf8 = unescape(encodeURIComponent(text));
  const bytes = new Uint8Array(utf8.length);
  for (let i = 0; i < utf8.length; i += 1) {
    bytes[i] = utf8.charCodeAt(i);
  }
  return bytes;
};

export const writeJson = (value: unknown) =>
  encodeText(JSON.stringify(value, null, 2));
export type FlutterDependencies = {
  material: boolean;
  grid: boolean;
  launcher: boolean;
};

export type ProjectMetadata =
  | { kind: "flutter"; dependencies: FlutterDependencies }
  | { kind: "compose"; entry: string }
  | { kind: "styled-components"; entry: string };

export const toPackageName = (rootName: string) =>
  rootName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "figma-export";
