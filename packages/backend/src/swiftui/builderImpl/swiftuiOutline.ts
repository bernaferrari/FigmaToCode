import { pathNumber, type ShapeOutline } from "../../common/shapeOutline";

export function swiftuiOutline(outline: ShapeOutline, scaled = true): string {
  const point = ([x, y]: readonly [number, number]) =>
    `CGPoint(x: rect.minX + ${scaled ? "rect.width * " : ""}${pathNumber(x)}, y: rect.minY + ${scaled ? "rect.height * " : ""}${pathNumber(y)})`;
  const commands = outline.commands.map((command) => {
    switch (command[0]) {
      case "M":
        return `path.move(to: ${point(command[1])})`;
      case "L":
        return `path.addLine(to: ${point(command[1])})`;
      case "Q":
        return `path.addQuadCurve(to: ${point(command[2])}, control: ${point(command[1])})`;
      case "C":
        return `path.addCurve(to: ${point(command[3])}, control1: ${point(command[1])}, control2: ${point(command[2])})`;
      case "Z":
        return "path.closeSubpath()";
    }
  });
  return `FigmaOutline { rect in\n  Path { path in\n${commands.map((command) => `    ${command}`).join("\n")}\n  }\n}`;
}

export const swiftOutlineSource = `struct FigmaOutline: Shape {
  let build: @Sendable (CGRect) -> Path
  func path(in rect: CGRect) -> Path { build(rect) }
}`;
