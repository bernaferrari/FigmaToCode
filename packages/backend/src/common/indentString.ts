// Only indent generated source lines. JavaScript's multiline anchors also match
// U+2028/U+2029 inside quoted strings, which would change the design's text.
export const indentString = (str: string, indentLevel = 2): string => {
  const indent = " ".repeat(indentLevel);
  return str
    .split("\n")
    .map((line) => (line.trim() ? indent + line : line))
    .join("\n");
};

export const indentStringFlutter = indentString;
