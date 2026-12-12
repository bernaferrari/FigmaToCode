import type { NormalizedTextSegment } from "../normalizedNode";
import { formatStyleAttribute } from "./commonFormatAttributes";
import { formatWithJSX } from "./parseJSX";
import { renderWebTextRuns, type WebTextRun } from "./textLinks";

type Paragraph = { runs: WebTextRun[]; format: NormalizedTextSegment };
const listType = (run: NormalizedTextSegment) =>
  run.listOptions?.type ?? "NONE";
const listLevel = (run: NormalizedTextSegment) =>
  Number.isFinite(run.indentation)
    ? Math.max(0, Math.floor(run.indentation))
    : 0;

export function renderWebParagraphs(
  segments: readonly NormalizedTextSegment[],
  lines: readonly string[][],
  renderRun: (text: string, index: number) => string,
  linkTargets: ReadonlySet<string>,
  jsx: boolean,
): { markup: string; structured: boolean } {
  const render = (runs: WebTextRun[]) =>
    renderWebTextRuns(runs, linkTargets, jsx);
  const needsParagraphs = segments.some(
    (segment) =>
      listType(segment) !== "NONE" ||
      segment.paragraphIndent ||
      segment.paragraphSpacing ||
      (segment.textWrapStyle && segment.textWrapStyle !== "AUTO"),
  );
  if (!needsParagraphs) {
    return {
      markup: render(
        lines.map((run, index) => ({
          content: renderRun(run.join("<br/>"), index),
          target: segments[index].hyperlink,
        })),
      ),
      structured: false,
    };
  }

  const paragraphs: Paragraph[] = [];
  let runs: WebTextRun[] = [];
  let first: NormalizedTextSegment | undefined;
  for (const [index, linesInRun] of lines.entries()) {
    const segment = segments[index];
    linesInRun.forEach((line, part) => {
      if (line) {
        first ??= segment;
        runs.push({
          content: renderRun(line, index),
          target: segment.hyperlink,
        });
      }
      if (part < linesInRun.length - 1) {
        paragraphs.push({ runs, format: first ?? segment });
        runs = [];
        first = undefined;
      }
    });
  }
  paragraphs.push({ runs, format: first ?? segments[segments.length - 1] });

  const style = (properties: Record<string, string>) =>
    formatStyleAttribute(
      Object.entries(properties).map(([key, value]) =>
        formatWithJSX(key, jsx, value),
      ),
      jsx,
    );
  function paragraph(index: number, tag: "p" | "li", nested = "") {
    const { format, runs } = paragraphs[index];
    const next = paragraphs[index + 1]?.format;
    const spacing =
      next &&
      (tag === "li" &&
      listType(next) !== "NONE" &&
      (listType(next) === listType(format) ||
        listLevel(next) > listLevel(format))
        ? format.listSpacing
        : format.paragraphSpacing);
    const properties: Record<string, string> = { margin: "0" };
    if (spacing) properties["margin-block-end"] = `${spacing}px`;
    if (format.paragraphIndent)
      properties["text-indent"] = `${format.paragraphIndent}px`;
    if (format.textWrapStyle === "BALANCE" || format.textWrapStyle === "PRETTY")
      properties["text-wrap"] = format.textWrapStyle.toLowerCase();
    return `<${tag} dir="auto"${style(properties)}>${render(runs) || "<br/>"}${nested}</${tag}>`;
  }

  let index = 0;
  function list(): string {
    const { format } = paragraphs[index];
    const type = listType(format);
    const level = listLevel(format);
    const tag = type === "ORDERED" ? "ol" : "ul";
    const items: string[] = [];
    while (index < paragraphs.length) {
      const item = paragraphs[index].format;
      if (listType(item) !== type || listLevel(item) !== level) break;
      const current = index++;
      let nested = "";
      while (
        index < paragraphs.length &&
        listType(paragraphs[index].format) !== "NONE" &&
        listLevel(paragraphs[index].format) > level
      )
        nested += list();
      items.push(paragraph(current, "li", nested));
    }
    const attributes = style({
      margin: "0",
      "padding-inline-start": "1.5em",
      "list-style-type": type === "ORDERED" ? "decimal" : "disc",
      "text-indent": "0",
    });
    return `<${tag}${attributes}>${items.join("")}</${tag}>`;
  }

  const blocks: string[] = [];
  while (index < paragraphs.length)
    blocks.push(
      listType(paragraphs[index].format) === "NONE"
        ? paragraph(index++, "p")
        : list(),
    );
  return { markup: blocks.join(""), structured: true };
}
