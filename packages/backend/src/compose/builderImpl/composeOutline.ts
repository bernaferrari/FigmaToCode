import { pathNumber, type ShapeOutline } from "../../common/shapeOutline";

export function composePathCommands(
  outline: ShapeOutline,
  coordinates: "normalized" | "dp" = "normalized",
): string {
  const method = {
    M: "moveTo",
    L: "lineTo",
    Q: "quadraticTo",
    C: "cubicTo",
    Z: "close",
  };
  const operations = outline.commands.map(
    ([command, ...points]) =>
      `${method[command]}(${points
        .flatMap(([x, y]) =>
          coordinates === "dp"
            ? [`${pathNumber(x)}.dp.toPx()`, `${pathNumber(y)}.dp.toPx()`]
            : [
                `size.width * ${pathNumber(x)}f`,
                `size.height * ${pathNumber(y)}f`,
              ],
        )
        .join(", ")})`,
  );
  if (outline.evenOdd)
    operations.unshift(
      "fillType = androidx.compose.ui.graphics.PathFillType.EvenOdd",
    );
  return operations.join("\n");
}
