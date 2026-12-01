// Dart and Swift use different interpolation and control-character escapes.
export function dartString(text: string): string {
  return JSON.stringify(text).replace(/\$/g, "\\$");
}

export function swiftString(text: string): string {
  // Swift string literals must explicitly encode control characters.
  // oxlint-disable-next-line no-control-regex
  const escaped = text.replace(/["\\\u0000-\u001f\u007f]/g, (char) => {
    if (char === '"' || char === "\\") return "\\" + char;
    if (char === "\n") return "\\n";
    if (char === "\r") return "\\r";
    if (char === "\t") return "\\t";
    return `\\u{${char.charCodeAt(0).toString(16)}}`;
  });
  return `"${escaped}"`;
}
