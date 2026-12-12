import { indentString } from "../common/indentString";

export function composeModifier(calls: readonly string[]): string {
  if (calls.length === 0) return "Modifier";
  if (calls.length === 1) return `Modifier.${calls[0]}`;
  return `Modifier\n${indentString(calls.map((call) => `.${call}`).join("\n"), 4)}`;
}

export function composeSpacer(modifier: string): string {
  const argument = `modifier = ${modifier}`;
  return modifier.includes("\n")
    ? `Spacer(\n${indentString(argument, 4)}\n)`
    : `Spacer(${argument})`;
}

export function composeCall(
  name: string,
  args: Record<string, string>,
): string {
  const parameters = Object.entries(args).map(
    ([key, value]) => `${key} = ${value}`,
  );
  return parameters.length
    ? `${name}(\n${indentString(parameters.join(",\n"), 4)}\n)`
    : `${name}()`;
}

export const composeLayout = (
  composable: string,
  children: string,
  args: Record<string, string> = {},
): string => {
  const call = Object.keys(args).length
    ? composeCall(composable, args)
    : composable;
  return `${call} {\n${indentString(children, 4)}\n}`;
};
