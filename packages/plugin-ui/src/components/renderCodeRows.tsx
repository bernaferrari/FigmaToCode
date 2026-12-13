import type { SyntaxHighlighterProps } from "react-syntax-highlighter";

type Renderer = NonNullable<SyntaxHighlighterProps["renderer"]>;
type Token = Parameters<Renderer>[0]["rows"][number];

// CSS uses RGBA, while Flutter and Compose emit 0xAARRGGBB.
function colorValue(literal: string) {
  return literal.startsWith("#")
    ? literal
    : "#" + literal.slice(4) + literal.slice(2, 4);
}

function renderToken(token: Token, index: number): React.ReactNode {
  if (token.type === "text") {
    const text = String(token.value ?? "");
    if (!text.includes("#") && !text.includes("0x")) return text;
    return text
      .split(/(#(?:[a-f\d]{8}|[a-f\d]{6}|[a-f\d]{3,4})\b|\b0x[a-f\d]{8}\b)/i)
      .map((part, i) =>
        i % 2 === 0 ? (
          part
        ) : (
          <span key={i} className="color-literal">
            <span
              aria-hidden="true"
              className="color-chip"
              style={{ backgroundColor: colorValue(part) }}
            />
            {part}
          </span>
        ),
      );
  }
  return (
    <span key={index} className={token.properties?.className?.join(" ")}>
      {token.children?.map(renderToken)}
    </span>
  );
}

export const renderCodeRows: Renderer = ({ rows }) => rows.map(renderToken);
