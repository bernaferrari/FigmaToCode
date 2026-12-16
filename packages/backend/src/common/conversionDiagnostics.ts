import { diamondGeometry } from "../flutter/flutterDiamond";
import { nativeMask } from "./nativeMasks";
import type { PluginSettings } from "types";
import type { NormalizedNode } from "../normalizedNode";
import { commonIsAbsolutePosition } from "./commonPosition";
import { designLinkURL, webLinkTargets } from "./textLinks";
import { nodeHasImageFill } from "./images";
import { retrieveTopFill } from "./retrieveFill";
import { commonStroke, lineCap, unevenSquareStroke } from "./commonStroke";
import { composeFreeformAnchors } from "../compose/composeDefaultBuilder";
import { webLineCap } from "./webLine";
import { isWebFramework } from "./layerSupport";
import { shapeOutline } from "./shapeOutline";
import { webCanRenderOutline } from "./webOutline";
import { getCommonRadius } from "./commonRadius";
import { isBoundedFreeformFrame, needsSwiftFreeform } from "./freeformLayout";
import { hasAutomaticGridPlacement } from "./gridFlow";
import {
  hasNativeParagraphFormatting,
  nativeParagraphs,
} from "./nativeParagraphs";
import { textUsesEllipsis } from "./commonTextHeightSpacing";
import { flutterOutline } from "../flutter/flutterOutline";

export function conversionDiagnostics(
  nodes: readonly NormalizedNode[],
  settings: PluginSettings,
): string[] {
  const framework = settings.framework;
  const web = isWebFramework(framework);
  const linkTargets = web
    ? webLinkTargets(nodes, settings.embedVectors)
    : new Set<string>();
  const diagnostics = new Set<string>();
  function visit(node: NormalizedNode) {
    const warn = (detail: string) =>
      diagnostics.add(`${node.name || node.id}: ${detail}`);
    if (!web && "isMask" in node && node.isMask && !nativeMask(node))
      warn(`${framework} does not preserve this clipping mask.`);
    if (
      (framework === "Flutter" || framework === "SwiftUI") &&
      node.type === "TEXT" &&
      node.styledTextSegments?.some(
        ({ textWrapStyle }) =>
          textWrapStyle === "BALANCE" || textWrapStyle === "PRETTY",
      )
    )
      warn(
        `${framework} uses its platform's default line breaking for this text.`,
      );
    if (
      !web &&
      node.type === "TEXT" &&
      textUsesEllipsis(node) &&
      (framework === "Flutter"
        ? nativeParagraphs(node)?.some(
            ({ format, spacing, depth }) =>
              spacing > 0 || depth > 0 || (format.paragraphIndent ?? 0) < 0,
          )
        : hasNativeParagraphFormatting(node.styledTextSegments ?? []))
    )
      warn(
        `${framework} uses a single text view to preserve truncation. Paragraph spacing and indentation may differ.`,
      );
    if (web && settings.embedVectors && node.canBeFlattened) return;
    const polygon = node.type === "STAR" || node.type === "POLYGON";
    const geometry =
      framework === "Flutter" ? flutterOutline(node) : shapeOutline(node);
    const outline = web ? webCanRenderOutline(node) : Boolean(geometry);
    if (polygon && outline && framework !== "Flutter" && !geometry?.authored) {
      const radius = getCommonRadius(node);
      if ("all" in radius && radius.all > 0)
        warn(`${framework} exports this outline with sharp corners.`);
    }
    const fill = retrieveTopFill(node.fills);
    const remoteImages =
      !settings.imagePlaceholderMode ||
      settings.imagePlaceholderMode === "remote";
    if (
      remoteImages &&
      node.type !== "TEXT" &&
      (web ? nodeHasImageFill(node) : fill?.type === "IMAGE")
    ) {
      if (framework === "Compose")
        warn(
          "Download an Android project to include this image as a drawable resource.",
        );
      else if (framework === "SwiftUI")
        warn(
          "Download a SwiftUI project to include this image in its asset catalog.",
        );
      else if (
        framework === "Flutter" ||
        framework === "Tailwind" ||
        (framework === "HTML" && !settings.embedImages)
      )
        warn("The generated code uses a placeholder for this image fill.");
    }
    if (
      framework === "Flutter" &&
      fill?.type === "GRADIENT_DIAMOND" &&
      (node.type === "TEXT" || node.type === "LINE" || !diamondGeometry(fill))
    )
      warn("Flutter omits the diamond gradient.");
    if (
      (framework === "SwiftUI" || framework === "Flutter") &&
      node.type === "TEXT" &&
      node.styledTextSegments?.some(({ fills }) => {
        const paint = retrieveTopFill(fills);
        return (
          paint &&
          "gradientStops" in paint &&
          (framework === "SwiftUI" || paint.type !== "GRADIENT_DIAMOND")
        );
      })
    ) {
      warn(`${framework} uses the first gradient stop as the text color.`);
    }
    if (framework === "SwiftUI" && node.type !== "TEXT") {
      const paints = [fill, ...node.strokes];
      if (paints.some((paint) => paint?.type === "GRADIENT_DIAMOND"))
        warn("SwiftUI omits the diamond gradient.");
      if (
        paints.some((paint) => {
          if (paint?.type !== "GRADIENT_RADIAL") return false;
          const [start, end, cross] = paint.gradientHandlePositions;
          if (!start || !end || !cross) return true;
          const dx = end.x - start.x;
          const dy = end.y - start.y;
          const cx = cross.x - start.x;
          const cy = cross.y - start.y;
          return (
            Math.abs(dx * cx + dy * cy) > 0.001 ||
            Math.abs(Math.hypot(dx, dy) - Math.hypot(cx, cy)) > 0.001
          );
        })
      )
        warn(
          "SwiftUI approximates the radial gradient using the primary handle's radius.",
        );
    }
    if (
      framework === "Compose" &&
      node.effects.some(
        (effect) =>
          effect.visible !== false &&
          (effect.type === "DROP_SHADOW" || effect.type === "INNER_SHADOW") &&
          effect.blendMode === "LINEAR_BURN",
      )
    )
      warn("Compose approximates linear burn shadows with normal blending.");
    if (
      node.grid &&
      hasAutomaticGridPlacement(node.grid) &&
      "children" in node &&
      (framework === "Compose" || framework === "Flutter") &&
      (node.children.some(
        (child) => child.visible !== false && !child.gridCell,
      ) ||
        (framework === "Flutter" &&
          node.grid.gridAutoTracks !== "ROWS" &&
          "itemReverseZIndex" in node &&
          node.itemReverseZIndex))
    )
      warn(
        `${framework} uses the authored grid positions to preserve the layer paint order.`,
      );
    if ("strokesIncludedInLayout" in node && node.strokesIncludedInLayout)
      warn(
        "Auto Layout stroke widths may affect spacing differently in the export.",
      );
    const stroke = commonStroke(node);
    const exactSquareStroke = stroke && unevenSquareStroke(node);
    if (
      framework === "Tailwind" &&
      stroke &&
      !("all" in stroke) &&
      (node.strokeAlign === "CENTER" || node.strokeAlign === "OUTSIDE")
    )
      warn("Tailwind paints the unequal stroke widths inside the layer.");
    if (
      stroke &&
      (framework === "SwiftUI" || framework === "Compose") &&
      !("all" in stroke) &&
      !exactSquareStroke
    )
      warn(`${framework} uses a uniform border for unequal stroke widths.`);
    if (
      stroke &&
      (node.type === "LINE" || (outline && geometry?.strokeOnly)) &&
      "strokeCap" in node &&
      node.strokeCap &&
      node.strokeCap !== "NONE" &&
      !(web && node.type === "LINE" ? webLineCap(node) : lineCap(node))
    )
      warn(`${framework} omits this line ending.`);
    if (
      node.type === "ELLIPSE" &&
      node.arcData &&
      !outline &&
      (node.arcData.innerRadius > 0 ||
        Math.abs(node.arcData.endingAngle - node.arcData.startingAngle) <
          Math.PI * 2 - 0.001)
    )
      warn("Arc or ring geometry is approximated by a full ellipse.");
    if (
      !web &&
      commonIsAbsolutePosition(node) &&
      !(
        node.parent?.layoutMode === "GRID" &&
        node.parent.grid &&
        !node.gridCell
      ) &&
      "constraints" in node &&
      node.constraints
    ) {
      const anchors =
        framework === "Compose" ? composeFreeformAnchors(node) : {};
      const unsupported = (axis: "horizontal" | "vertical") => {
        const mode = node.constraints?.[axis];
        if (!mode || mode === "MIN" || anchors[axis]) return false;
        if (isBoundedFreeformFrame(node.parent)) {
          if (framework === "SwiftUI" && needsSwiftFreeform(node.parent))
            return false;
          if (
            framework === "Compose" &&
            (mode === "SCALE" || mode === "STRETCH")
          )
            return false;
        }
        return framework !== "Flutter";
      };
      if (unsupported("horizontal") || unsupported("vertical"))
        warn(
          `${framework} cannot preserve all of the frame's resize constraints.`,
        );
    }
    if (
      node.type === "TEXT" &&
      node.styledTextSegments?.some(
        ({ hyperlink }) =>
          hyperlink &&
          !designLinkURL(hyperlink) &&
          !(
            web &&
            hyperlink.type === "NODE" &&
            linkTargets.has(hyperlink.value)
          ),
      )
    )
      warn("Some design links may need to be wired up in the exported view.");
    if (
      node.type === "TEXT" &&
      node.styledTextSegments?.some(({ fills }) =>
        fills.some(
          ({ blendMode }) =>
            blendMode && blendMode !== "NORMAL" && blendMode !== "PASS_THROUGH",
        ),
      )
    )
      warn("Text fill blend modes are approximated with normal blending.");
    if ("children" in node && node.type !== "BOOLEAN_OPERATION")
      for (const child of node.children) visit(child);
  }
  for (const node of nodes) visit(node);
  return [...diagnostics];
}
