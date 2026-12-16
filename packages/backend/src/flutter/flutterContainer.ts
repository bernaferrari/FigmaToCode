import { diamondGeometry } from "./flutterDiamond";
import { retrieveTopFill } from "../common/retrieveFill";
import type { ImagePlaceholderMode } from "types";
import type { NormalizedNode } from "../normalizedNode";
import { flutterBorder, flutterStrokeAlign } from "./builderImpl/flutterBorder";
import { flutterSize } from "./builderImpl/flutterSize";
import { flutterPadding } from "./builderImpl/flutterPadding";
import { flutterShadow } from "./builderImpl/flutterShadow";
import {
  flutterBoxDecorationColor,
  flutterGradientStops,
  flutterColorFromFills,
} from "./builderImpl/flutterColor";
import {
  generateWidgetCode,
  skipDefaultProperty,
} from "../common/numToAutoFixed";
import { numberToFixedString } from "../common/numToAutoFixed";
import { getCommonRadius } from "../common/commonRadius";
import { commonStroke, hasStrokeDashes, lineCap } from "../common/commonStroke";
import { generateRotationMatrix } from "./builderImpl/flutterBlend";
import { flutterOutline, flutterOutlineBorder } from "./flutterOutline";

export const flutterContainer = (
  node: NormalizedNode,
  child: string,
  imagePlaceholderMode: ImagePlaceholderMode = "remote",
): string => {
  // Rounding a transformed layer can produce a tiny negative dimension.
  if (node.width < 0 || node.height < 0) {
    return child;
  }

  const isLine = node.type === "LINE";
  const content = isLine ? flutterLine(node) : child;
  const stroke = isLine ? null : commonStroke(node);
  const sides = stroke && !("all" in stroke) ? stroke : null;
  const radius = generateBorderRadius(node);
  // Flutter paints a square nonuniform Border inside its own bounds. Expand the
  // paint box for outside/center strokes without moving or resizing the layer.
  const outset =
    node.strokeAlign === "OUTSIDE"
      ? 1
      : node.strokeAlign === "CENTER"
        ? 0.5
        : 0;
  const outerBorder = sides && !radius && outset > 0;
  const propBoxDecoration = getDecoration(
    node,
    imagePlaceholderMode,
    radius,
    outerBorder ? "" : flutterBorder(node, stroke),
  );
  const { width, height, constraints } = flutterSize(node);

  const clipBehavior =
    "clipsContent" in node && node.clipsContent === true
      ? "Clip.antiAlias"
      : "";

  const matrix = generateRotationMatrix(node);
  const properties = {
    transform: outerBorder ? "" : matrix,
    width,
    height,
    padding: "paddingLeft" in node ? flutterPadding(node) : "",
    clipBehavior,
    decoration: clipBehavior
      ? propBoxDecoration
      : skipDefaultProperty(propBoxDecoration, "BoxDecoration()"),
  };
  let result = content || "const SizedBox.shrink()";
  if (Object.values(properties).some(Boolean)) {
    result = generateWidgetCode("Container", {
      ...properties,
      child: content,
    });
  }
  if (Object.keys(constraints).length) {
    result = generateWidgetCode("ConstrainedBox", {
      constraints: generateWidgetCode("BoxConstraints", constraints),
      child: result,
    });
  }

  if (outerBorder) {
    const border = generateWidgetCode("BoxDecoration", {
      border: flutterBorder(node, stroke, true),
    });
    const overlay = generateWidgetCode("Positioned", {
      left: -outset * sides.left,
      top: -outset * sides.top,
      right: -outset * sides.right,
      bottom: -outset * sides.bottom,
      child: generateWidgetCode("IgnorePointer", {
        child: generateWidgetCode("DecoratedBox", { decoration: border }),
      }),
    });
    result = generateWidgetCode("Stack", {
      fit: "StackFit.passthrough",
      clipBehavior: "Clip.none",
      children: [result, overlay],
    });
    if (matrix)
      result = generateWidgetCode("Transform", {
        transform: matrix,
        child: result,
      });
  }
  return result;
};

function flutterLine(node: NormalizedNode<"LINE">): string {
  const color = flutterColorFromFills(node, "strokes");
  const weight = node.strokeWeight;
  if (!color || typeof weight !== "number" || weight <= 0) return "";
  const cap = lineCap(node);
  const capOutset = cap ? weight / 2 : 0;
  let child = generateWidgetCode("ColoredBox", { color });
  const pattern = hasStrokeDashes(node)
    ? node.dashPattern.map((length) =>
        length > 0 ? Math.max(0.01, length) : 0,
      )
    : [];
  if (cap || pattern.length) {
    const even = pattern.length % 2 ? [...pattern, ...pattern] : pattern;
    child = generateWidgetCode("CustomPaint", {
      painter: `FigmaLinePainter(${color}, const [${even.join(", ")}], StrokeCap.${cap?.toLowerCase() ?? "butt"})`,
    });
  }

  // A positioned strip paints once around the line axis without changing layout.
  return generateWidgetCode("Stack", {
    fit: "StackFit.passthrough",
    clipBehavior: "Clip.none",
    children: [
      "const SizedBox.shrink()",
      generateWidgetCode("Positioned", {
        left: -capOutset,
        right: -capOutset,
        top: -weight / 2,
        height: weight,
        child,
      }),
    ],
  });
}

const getDecoration = (
  node: NormalizedNode,
  imagePlaceholderMode: ImagePlaceholderMode,
  borderRadius: string,
  border: string,
): string => {
  if (!("fills" in node)) {
    return "";
  }

  const propBoxShadow = flutterShadow(node);
  const outline = flutterOutline(node);
  const decorationBackground = outline?.strokeOnly
    ? {}
    : flutterBoxDecorationColor(node, "fills", imagePlaceholderMode);

  let shapeDecorationBorder = "";
  if (outline) {
    shapeDecorationBorder = flutterOutlineBorder(
      outline,
      generateBorderSideCode(node),
      node,
    );
  } else if (node.type === "STAR") {
    shapeDecorationBorder = generateStarBorder(node);
  } else if (node.type === "POLYGON") {
    shapeDecorationBorder = generatePolygonBorder(node);
  } else if (node.type === "ELLIPSE") {
    shapeDecorationBorder = generateOvalBorder(node);
  }

  const fill = retrieveTopFill(node.fills);
  const diamond =
    !outline?.strokeOnly &&
    fill?.type === "GRADIENT_DIAMOND" &&
    diamondGeometry(fill);
  const background = diamond ? { gradient: "gradient" } : decorationBackground;
  const decoration = shapeDecorationBorder
    ? generateWidgetCode("ShapeDecoration", {
        ...background,
        shape: shapeDecorationBorder,
        shadows: propBoxShadow,
      })
    : generateWidgetCode("BoxDecoration", {
        ...background,
        borderRadius,
        border,
        boxShadow: propBoxShadow,
      });
  if (!diamond) return decoration;
  return generateWidgetCode("FigmaDiamondDecoration", {
    ...diamond,
    ...flutterGradientStops(fill),
    decorate: `(gradient) => ${decoration}`,
  });
};

const generateBorderSideCode = (node: NormalizedNode): string => {
  const strokeWidth = getSingleStrokeWidth(node);
  if (!strokeWidth) return "";

  return generateWidgetCode("BorderSide", {
    width: strokeWidth,
    strokeAlign: flutterStrokeAlign(node),
    color: skipDefaultProperty(
      flutterColorFromFills(node, "strokes"),
      "Colors.black",
    ),
  });
};

const getSingleStrokeWidth = (node: NormalizedNode) => {
  if (
    "strokes" in node &&
    (node.strokes.length === 0 ||
      node.strokes.every((d) => d.visible === false))
  ) {
    return 0;
  }

  const stroke = commonStroke(node);
  if (stroke === null) {
    return 0;
  }

  if ("all" in stroke) {
    return stroke.all;
  }

  return Math.max(stroke?.bottom, stroke?.top, stroke?.left, stroke?.right);
};

const generateStarBorder = (node: NormalizedNode<"STAR">): string => {
  const points = node.pointCount;
  const innerRadiusRatio = node.innerRadius;
  const cornerRadius = node.cornerRadius;

  const pointRounding = typeof cornerRadius === "number" ? cornerRadius : 0;
  const valleyRounding = 0; // Assuming no valley rounding, modify if needed
  const rotation = 0; // Assuming no rotation, modify if needed
  const squash = 0; // Assuming no squash, modify if needed

  return generateWidgetCode("StarBorder", {
    side: generateBorderSideCode(node),
    points: numberToFixedString(points),
    innerRadiusRatio: numberToFixedString(innerRadiusRatio),
    pointRounding: numberToFixedString(pointRounding),
    valleyRounding: numberToFixedString(valleyRounding),
    rotation: numberToFixedString(rotation),
    squash: numberToFixedString(squash),
  });
};

const generateOvalBorder = (node: NormalizedNode<"ELLIPSE">): string => {
  return generateWidgetCode("OvalBorder", {
    side: generateBorderSideCode(node),
  });
};

const generatePolygonBorder = (node: NormalizedNode<"POLYGON">): string => {
  const points = node.pointCount;

  return generateWidgetCode("StarBorder.polygon", {
    side: generateBorderSideCode(node),
    sides: numberToFixedString(points),
    borderRadius: generateBorderRadius(node),
  });
};

const generateBorderRadius = (node: NormalizedNode): string => {
  const radius = getCommonRadius(node);
  if ("all" in radius) {
    if (radius.all === 0) {
      return "";
    }
    return `BorderRadius.circular(${numberToFixedString(radius.all)})`;
  }

  return generateWidgetCode("BorderRadius.only", {
    topLeft: skipDefaultProperty(
      `Radius.circular(${numberToFixedString(radius.topLeft)})`,
      "Radius.circular(0)",
    ),
    topRight: skipDefaultProperty(
      `Radius.circular(${numberToFixedString(radius.topRight)})`,
      "Radius.circular(0)",
    ),
    bottomLeft: skipDefaultProperty(
      `Radius.circular(${numberToFixedString(radius.bottomLeft)})`,
      "Radius.circular(0)",
    ),
    bottomRight: skipDefaultProperty(
      `Radius.circular(${numberToFixedString(radius.bottomRight)})`,
      "Radius.circular(0)",
    ),
  });
};
