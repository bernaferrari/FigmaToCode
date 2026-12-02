import type { Paint, GradientPaint } from "../../api_types";
import type { NormalizedNode } from "../../normalizedNode";
import { retrieveTopFill } from "../../common/retrieveFill";
import { numberToFixedString } from "../../common/numToAutoFixed";

/**
 * Retrieve the SwiftUI color for a Paint object
 * @param fill The paint object to extract color from
 */
export const swiftUISolidColor = (fill: Paint): string => {
  if (fill && fill.type === "SOLID") {
    return swiftuiColor(fill.color, fill.opacity ?? 1.0);
  } else if (
    fill &&
    (fill.type === "GRADIENT_LINEAR" ||
      fill.type === "GRADIENT_ANGULAR" ||
      fill.type === "GRADIENT_RADIAL")
  ) {
    if (fill.gradientStops.length > 0) {
      return swiftuiColor(fill.gradientStops[0].color, fill.opacity ?? 1.0);
    }
  }

  return "";
};

/** Generate the background paint for a SwiftUI shape or frame. */
export const swiftuiBackground = (node: NormalizedNode): string => {
  const fill = retrieveTopFill(node.fills);
  return fill?.type === "GRADIENT_LINEAR"
    ? swiftuiGradient(fill)
    : swiftuiSolidColorFromDirectFills(node.fills);
};

/**
 * Retrieve the SwiftUI solid color directly from fills when existent, otherwise ""
 * @param fills The fills array to process
 */
export const swiftuiSolidColorFromDirectFills = (
  fills: ReadonlyArray<Paint>,
): string => {
  const fill = retrieveTopFill(fills);

  if (fill && fill.type === "SOLID") {
    // opacity should only be null on set, not on get. But better be prevented.
    const opacity = fill.opacity ?? 1.0;
    return swiftuiColor(fill.color, opacity);
  } else if (fill?.type === "GRADIENT_LINEAR") {
    return swiftuiRGBAColor(fill.gradientStops[0].color);
  } else if (fill?.type === "IMAGE") {
    return swiftuiColor(
      {
        r: 0.5,
        g: 0.23,
        b: 0.27,
      },
      0.5,
    );
  }

  return "";
};

/** Keep the normalized handles and each stop’s location. */
export const swiftuiGradient = (fill: GradientPaint): string => {
  if (fill.type !== "GRADIENT_LINEAR") return "";
  const [start, end] = fill.gradientHandlePositions;
  const point = ({ x, y }: Vector) => `UnitPoint(x: ${x}, y: ${y})`;
  const stops = fill.gradientStops.map(
    ({ color, position }) =>
      `.init(color: ${swiftuiColor(color, color.a * (fill.opacity ?? 1))}, location: ${position})`,
  );
  return `LinearGradient(stops: [${stops.join(", ")}], startPoint: ${point(start)}, endPoint: ${point(end)})`;
};

export const swiftuiRGBAColor = (color: RGBA) => swiftuiColor(color, color.a);

export const swiftuiColor = (color: RGB, opacity: number): string => {
  // Using Color.black.opacity() is not reccomended, as per:
  // https://stackoverflow.com/a/56824114/4418073
  // Therefore, only use Color.black/white when opacity is 1.
  if (color.r + color.g + color.b === 0 && opacity === 1) {
    return ".black";
  }

  if (color.r + color.g + color.b === 3 && opacity === 1) {
    return ".white";
  }

  const r = `red: ${Number(color.r.toFixed(5))}`;
  const g = `green: ${Number(color.g.toFixed(5))}`;
  const b = `blue: ${Number(color.b.toFixed(5))}`;

  const opacityAttr =
    opacity !== 1.0 ? `.opacity(${numberToFixedString(opacity)})` : "";

  return `Color(${r}, ${g}, ${b})${opacityAttr}`;
};
