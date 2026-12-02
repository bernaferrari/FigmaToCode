import { indentString } from "../common/indentString";

export const composeLayout = (
  composable: string,
  children: string,
  args: Record<string, string> = {},
): string => {
  const parameters = Object.entries(args).map(
    ([key, value]) => `${key} = ${value}`,
  );
  const call = parameters.length
    ? `${composable}(\n${indentString(parameters.join(",\n"), 4)}\n)`
    : composable;
  return `${call} {\n${indentString(children, 4)}\n}`;
};
