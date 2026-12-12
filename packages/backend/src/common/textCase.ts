import type { NormalizedTextSegment } from "../normalizedNode";

// A styled run can begin halfway through a word. Read its boundary from the
// paragraph before applying the case, so style changes don't create new words.
export function titleCaseRun(
  characters: string,
  run: Pick<NormalizedTextSegment, "characters" | "start">,
): string {
  const previous =
    run.start > 0
      ? characters.slice(0, run.start).match(/.$/su)?.[0]
      : undefined;
  const startsAWord =
    previous == null || !/[\p{L}\p{M}\p{N}'’]/u.test(previous);
  return run.characters
    .toLowerCase()
    .replace(
      /(^|[^\p{L}\p{M}\p{N}'’])(\p{L})/gu,
      (match, boundary: string, initial: string, index: number) =>
        boundary || index !== 0 || startsAWord
          ? boundary + initial.toUpperCase()
          : match,
    );
}

export function nativeTextCase(
  characters: string,
  run: NormalizedTextSegment,
): string {
  if (run.textCase === "UPPER") return run.characters.toUpperCase();
  if (run.textCase === "LOWER") return run.characters.toLowerCase();
  if (run.textCase === "TITLE" || run.textCase === "SMALL_CAPS_FORCED")
    return titleCaseRun(characters, run);
  return run.characters;
}

export function nativeFontFeatures(run: NormalizedTextSegment): string[] {
  const result = [];
  if (run.openTypeFeatures.SUBS) result.push("subs");
  else if (run.openTypeFeatures.SUPS) result.push("sups");
  if (run.textCase === "SMALL_CAPS" || run.textCase === "SMALL_CAPS_FORCED")
    result.push("smcp");
  if (run.textCase === "SMALL_CAPS") result.push("c2sc");
  return result;
}
