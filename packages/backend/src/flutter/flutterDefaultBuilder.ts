import {
  gridOverlayPlacement,
  type FreeformAxis,
} from "../common/freeformLayout";
import { pathNumber } from "../common/shapeOutline";
import type { ImagePlaceholderMode } from "types";
import type { NormalizedNode } from "../normalizedNode";
import {
  flutterVisibility,
  flutterOpacity,
  flutterRotation,
} from "./builderImpl/flutterBlend";

import { flutterSize } from "./builderImpl/flutterSize";
import { flutterContainer } from "./flutterContainer";
import {
  commonIsAbsolutePosition,
  getCommonPositionValue,
} from "../common/commonPosition";
import {
  generateWidgetCode,
  numberToFixedString as num,
} from "../common/numToAutoFixed";

function positionedInsets(
  mode: ConstraintType | undefined,
  start: number,
  size: number,
  extent: number,
  fill: boolean,
  available: string,
): [number | string, number | string] {
  const end = extent - start - size;
  switch (mode) {
    case "MAX":
      // A single trailing inset leaves the positioned child's axis unbounded.
      return [fill ? -end : "", end];
    case "STRETCH":
      return [start, end];
    case "CENTER": {
      const offset = num(start - extent / 2);
      return [
        `${available} / 2 + (${offset})`,
        fill ? `-(${available} / 2 + (${offset}))` : "",
      ];
    }
    case "SCALE":
      if (extent > 0)
        return [
          `${available} * ${start / extent}`,
          `${available} * ${end / extent}`,
        ];
  }
  // Opposite insets give FILL a finite frame-sized constraint at its offset.
  return [start, fill ? -start : ""];
}

function flutterGridOverlay(
  node: NormalizedNode,
  frame: NormalizedNode,
  child: string,
) {
  const plan = gridOverlayPlacement(node, frame);
  const positioned = (
    axis: FreeformAxis,
    dimension: "Width" | "Height",
    authored: number,
    fill: boolean,
  ) => {
    const extent = `(gridBounds.hasTight${dimension} ? gridBounds.max${dimension} : bounds.max${dimension})`;
    const resolve = (value: NonNullable<FreeformAxis["size"]>) =>
      value.fraction === 0
        ? num(value.offset)
        : `${extent} * ${pathNumber(value.fraction)} + (${pathNumber(value.offset)})`;
    const origin = resolve({
      ...axis.origin,
      offset: axis.origin.offset - axis.anchor * authored,
    });
    const size = axis.size
      ? `(${resolve(axis.size)}).clamp(0.0, double.infinity).toDouble()`
      : fill
        ? extent
        : "";
    return [origin, size];
  };
  const [left, width] = positioned(
    plan.x,
    "Width",
    node.width,
    node.layoutSizingHorizontal === "FILL",
  );
  const [top, height] = positioned(
    plan.y,
    "Height",
    node.height,
    node.layoutSizingVertical === "FILL",
  );
  return generateWidgetCode("Positioned.fill", {
    child: generateWidgetCode("LayoutBuilder", {
      builder: `(context, bounds) => Stack(clipBehavior: Clip.none, children: [${generateWidgetCode("Positioned", { left, top, width, height, child })}])`,
    }),
  });
}

export class FlutterDefaultBuilder {
  child: string;
  usesImageFilter = false;
  rotationApplied: boolean = false;
  imagePlaceholderMode: ImagePlaceholderMode;

  constructor(
    optChild: string,
    imagePlaceholderMode: ImagePlaceholderMode = "remote",
  ) {
    this.child = optChild;
    this.imagePlaceholderMode = imagePlaceholderMode;
  }

  createContainer(node: NormalizedNode): this {
    this.child = flutterContainer(node, this.child, this.imagePlaceholderMode);
    this.rotationApplied = true;

    return this;
  }

  blendAttr(node: NormalizedNode): this {
    const blur = node.effects.find(
      (effect) =>
        effect.type === "LAYER_BLUR" &&
        effect.visible !== false &&
        effect.radius > 0,
    );
    if (this.child && blur?.type === "LAYER_BLUR") {
      this.usesImageFilter = true;
      this.child = generateWidgetCode("ImageFiltered", {
        imageFilter: `ImageFilter.blur(sigmaX: ${blur.radius}, sigmaY: ${blur.radius})`,
        child: this.child,
      });
    }
    // Only apply rotation via Transform if it wasn't already handled in the container
    if ("rotation" in node && !this.rotationApplied) {
      this.child = flutterRotation(node, this.child);
    }

    if ("visible" in node) {
      this.child = flutterVisibility(node, this.child);
    }
    if ("opacity" in node) {
      this.child = flutterOpacity(node, this.child);
    }
    return this;
  }

  position(node: NormalizedNode): this {
    if (!node.parent || !this.child) return this;
    if (commonIsAbsolutePosition(node)) {
      if (
        node.parent.layoutMode === "GRID" &&
        node.parent.grid &&
        !node.gridCell
      ) {
        this.child = flutterGridOverlay(node, node.parent, this.child);
        return this;
      }
      const { x, y } = getCommonPositionValue(node);
      const constraints = "constraints" in node ? node.constraints : undefined;
      const usesParentSize = (mode?: ConstraintType) =>
        mode === "CENTER" || mode === "SCALE";
      const dynamic = [constraints?.horizontal, constraints?.vertical].some(
        usesParentSize,
      );
      const [left, right] = positionedInsets(
        constraints?.horizontal,
        x,
        node.width,
        node.parent.width,
        node.layoutSizingHorizontal === "FILL",
        "bounds.maxWidth",
      );
      const [top, bottom] = positionedInsets(
        constraints?.vertical,
        y,
        node.height,
        node.parent.height,
        node.layoutSizingVertical === "FILL",
        "bounds.maxHeight",
      );
      const positioned = generateWidgetCode("Positioned", {
        left,
        top,
        right,
        bottom,
        child: this.child,
      });
      this.child = dynamic
        ? generateWidgetCode("Positioned.fill", {
            child: generateWidgetCode("LayoutBuilder", {
              builder: `(context, bounds) => Stack(clipBehavior: Clip.none, children: [${positioned}])`,
            }),
          })
        : positioned;
    } else {
      const size = flutterSize(node);
      if (size.isExpanded)
        this.child = generateWidgetCode(
          size.cappedMainAxis ? "Flexible" : "Expanded",
          { child: this.child },
        );
    }
    return this;
  }
}
