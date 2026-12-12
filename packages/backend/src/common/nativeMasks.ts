import type { NormalizedNode } from "../normalizedNode";
import { isBoundedFreeformFrame } from "./freeformLayout";
import { rectangleMask, uniformMaskOpacity } from "./maskLayers";
import {
  fullEllipsePath,
  shapeOutline,
  type PathCommand,
  type ShapeOutline,
} from "./shapeOutline";

export function nativeMask(node: NormalizedNode):
  | {
      outline: ShapeOutline;
      opacity: number;
    }
  | undefined {
  const parent = node.parent;
  if (!(parent?.type === "GROUP" || isBoundedFreeformFrame(parent))) return;
  if (node.width <= 0 || node.height <= 0) return;
  const opacity = uniformMaskOpacity(node);
  if (opacity === undefined) return;
  const outline = shapeOutline(node);
  if (outline?.strokeOnly) return;
  const path =
    outline?.commands ??
    (node.type === "ELLIPSE"
      ? fullEllipsePath()
      : node.type === "RECTANGLE"
        ? rectangleMask(node)
        : undefined);
  if (!path) return;

  const angle =
    (-((node.rotation ?? 0) + (node.cumulativeRotation ?? 0)) * Math.PI) / 180;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const point = ([x, y]: readonly [number, number]) =>
    [
      node.x + x * node.width * cos - y * node.height * sin,
      node.y + x * node.width * sin + y * node.height * cos,
    ] as const;
  const commands = path.map((command): PathCommand => {
    switch (command[0]) {
      case "M":
      case "L":
        return [command[0], point(command[1])];
      case "Q":
        return ["Q", point(command[1]), point(command[2])];
      case "C":
        return ["C", point(command[1]), point(command[2]), point(command[3])];
      case "Z":
        return command;
    }
  });
  return {
    opacity,
    outline: {
      commands,
      evenOdd: outline?.evenOdd ?? false,
      strokeOnly: false,
    },
  };
}
