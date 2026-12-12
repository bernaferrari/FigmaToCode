import type { Paint, GradientPaint } from "../../api_types";
import type { NormalizedNode } from "../../normalizedNode";
import { retrieveTopFill } from "../../common/retrieveFill";
import { numberToFixedString } from "../../common/numToAutoFixed";

/**
 * Retrieve the SwiftUI color for a Paint object
 * @param fill The paint object to extract color from
 */
export const swiftUISolidColor = (fill: Paint): string => {
  if (fill.type === "SOLID") {
    return swiftuiColor(fill.color, fill.opacity ?? 1.0);
  }
  if ("gradientStops" in fill && fill.gradientStops[0]) {
    const { color } = fill.gradientStops[0];
    return swiftuiColor(color, color.a * (fill.opacity ?? 1.0));
  }

  return "";
};

/** Generate the background paint for a SwiftUI shape or frame. */
export const swiftuiBackground = (node: NormalizedNode): string => {
  const fill = retrieveTopFill(node.fills);
  return fill && "gradientStops" in fill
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

  if (fill?.type === "IMAGE") {
    return swiftuiColor(
      {
        r: 0.5,
        g: 0.23,
        b: 0.27,
      },
      0.5,
    );
  }

  return fill ? swiftUISolidColor(fill) : "";
};

/** Keep the normalized handles and each stop’s location. */
export const swiftuiGradient = (fill: GradientPaint): string => {
  const [start, end, cross] = fill.gradientHandlePositions;
  if (!start || !end || !fill.gradientStops.length) return "";
  const point = ({ x, y }: Vector) => `UnitPoint(x: ${x}, y: ${y})`;
  const style = (reverse = false) => {
    const stops = fill.gradientStops.map(
      ({ color, position }) =>
        `.init(color: ${swiftuiColor(color, color.a * (fill.opacity ?? 1))}, location: ${reverse ? 1 - position : position})`,
    );
    if (reverse) stops.reverse();
    return `stops: [${stops.join(", ")}]`;
  };
  if (fill.type === "GRADIENT_LINEAR") {
    return `LinearGradient(${style()}, startPoint: ${point(start)}, endPoint: ${point(end)})`;
  }
  if (fill.type === "GRADIENT_RADIAL") {
    // SwiftUI scales a unit-space circle with the view. Different handle radii
    // or a skew in that space are approximated using the primary radius.
    const radius = Math.hypot(end.x - start.x, end.y - start.y);
    return radius > 0
      ? `EllipticalGradient(${style()}, center: ${point(start)}, endRadiusFraction: ${radius})`
      : swiftUISolidColor(fill);
  }
  if (fill.type === "GRADIENT_ANGULAR") {
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const reversed = Boolean(
      cross &&
      (end.x - start.x) * (cross.y - start.y) <
        (end.y - start.y) * (cross.x - start.x),
    );
    const from = reversed ? angle - Math.PI * 2 : angle;
    return `AngularGradient(${style(reversed)}, center: ${point(start)}, startAngle: .radians(${from}), endAngle: .radians(${from + Math.PI * 2}))`;
  }
  return "";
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
