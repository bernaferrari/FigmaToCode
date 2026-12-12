// Shared by every layered frame in an export. Flex and Wrap still measure the
// real children, so text, baselines and flex weights use Flutter's own layout.
export const flowHelperName = "figma_layer_stack.dart";
export const flowHelperImports = `import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';`;

export const flowHelper = `class FigmaLayerStack extends Stack {
  const FigmaLayerStack({
    required this.order,
    this.overlap = 0,
    required super.children,
  }) : super(
         fit: StackFit.passthrough,
         alignment: Alignment.topLeft,
         clipBehavior: Clip.none,
       );

  // Indices address the flow children first, followed by the positioned layers.
  final List<int> order;
  final double overlap;

  @override
  RenderStack createRenderObject(BuildContext context) =>
      _LayerStack(order, overlap);

  @override
  void updateRenderObject(BuildContext context, RenderStack renderObject) {
    (renderObject as _LayerStack).configure(order, overlap);
  }
}

class FigmaLayerFlex extends Flex {
  const FigmaLayerFlex({
    required super.direction,
    super.mainAxisSize,
    super.mainAxisAlignment,
    super.crossAxisAlignment,
    super.textDirection,
    super.textBaseline,
    super.spacing,
    super.children,
  });
  @override
  RenderFlex createRenderObject(BuildContext context) {
    final render = _LayerFlex();
    updateRenderObject(context, render);
    return render;
  }
}

class FigmaLayerWrap extends Wrap {
  const FigmaLayerWrap({
    super.direction,
    super.spacing,
    super.runSpacing,
    super.alignment,
    super.runAlignment,
    super.crossAxisAlignment,
    super.textDirection,
    super.children,
  });
  @override
  RenderWrap createRenderObject(BuildContext context) {
    final render = _LayerWrap();
    updateRenderObject(context, render);
    return render;
  }
}

mixin _LayerPaint on RenderBox {
  _LayerStack get stack =>
      (parent is RenderPadding ? parent!.parent : parent)! as _LayerStack;

  @override
  void paint(PaintingContext context, Offset offset) {
    stack.paintLayers(context, offset - stack.flowOrigin);
  }
}

class _LayerWrap extends RenderWrap with _LayerPaint {}

class _LayerFlex extends RenderFlex with _LayerPaint {
  @override
  void performLayout() {
    super.performLayout();
    final gap = stack.overlap;
    if (gap == 0) return;
    var i = 0;
    for (
      var child = firstChild;
      child != null;
      child = childAfter(child), i++
    ) {
      final data = child.parentData! as FlexParentData;
      final rtl =
          direction == Axis.horizontal && textDirection == TextDirection.rtl;
      final shift = -(rtl ? childCount - 1 - i : i) * gap;
      data.offset += direction == Axis.horizontal
          ? Offset(shift, 0)
          : Offset(0, shift);
    }
  }
}

class _LayerStack extends RenderStack {
  _LayerStack(this.order, this.overlap)
    : super(
        fit: StackFit.passthrough,
        alignment: Alignment.topLeft,
        clipBehavior: Clip.none,
      );
  List<int> order;
  double overlap;
  List<RenderBox> layers = [];

  void configure(List<int> nextOrder, double nextOverlap) {
    if (identical(order, nextOrder) && overlap == nextOverlap) return;
    if (overlap != nextOverlap) flow?.markNeedsLayout();
    order = nextOrder;
    overlap = nextOverlap;
    markNeedsLayout();
  }

  RenderBox? get flow {
    final child = firstChild;
    return child is RenderPadding ? child.child : child;
  }

  Offset get flowOrigin => (flow!.parentData! as BoxParentData).offset;

  Offset layerOffset(RenderBox layer) {
    final offset = (layer.parentData! as BoxParentData).offset;
    return layer.parent == flow ? flowOrigin + offset : offset;
  }

  // Give Flex back the space shared by overlapping neighbors, including when
  // distributing Expanded children. The frame reports the occupied extent.
  Size get sharedSpace {
    final flex = flow;
    if (overlap == 0 || flex is! RenderFlex || flex.childCount < 2)
      return Size.zero;
    final length = overlap * (flex.childCount - 1);
    return flex.direction == Axis.horizontal
        ? Size(length, 0)
        : Size(0, length);
  }

  BoxConstraints flowConstraints(BoxConstraints bounds) {
    final extra = sharedSpace;
    return BoxConstraints(
      minWidth: bounds.minWidth + extra.width,
      maxWidth: bounds.maxWidth + extra.width,
      minHeight: bounds.minHeight + extra.height,
      maxHeight: bounds.maxHeight + extra.height,
    );
  }

  Size occupied(BoxConstraints bounds, Size measured) {
    final extra = sharedSpace;
    return bounds.constrain(
      Size(measured.width - extra.width, measured.height - extra.height),
    );
  }

  @override
  Size computeDryLayout(BoxConstraints bounds) =>
      occupied(bounds, firstChild!.getDryLayout(flowConstraints(bounds)));
  @override
  double computeMinIntrinsicWidth(double h) =>
      (firstChild!.getMinIntrinsicWidth(h + sharedSpace.height) -
              sharedSpace.width)
          .clamp(0, double.infinity)
          .toDouble();
  @override
  double computeMaxIntrinsicWidth(double h) =>
      (firstChild!.getMaxIntrinsicWidth(h + sharedSpace.height) -
              sharedSpace.width)
          .clamp(0, double.infinity)
          .toDouble();
  @override
  double computeMinIntrinsicHeight(double w) =>
      (firstChild!.getMinIntrinsicHeight(w + sharedSpace.width) -
              sharedSpace.height)
          .clamp(0, double.infinity)
          .toDouble();
  @override
  double computeMaxIntrinsicHeight(double w) =>
      (firstChild!.getMaxIntrinsicHeight(w + sharedSpace.width) -
              sharedSpace.height)
          .clamp(0, double.infinity)
          .toDouble();
  @override
  double? computeDryBaseline(BoxConstraints bounds, TextBaseline baseline) =>
      firstChild!.getDryBaseline(flowConstraints(bounds), baseline);
  @override
  double? computeDistanceToActualBaseline(TextBaseline baseline) =>
      firstChild!.getDistanceToBaseline(baseline, onlyReal: true);

  @override
  void performLayout() {
    final padded = firstChild!;
    padded.layout(flowConstraints(constraints), parentUsesSize: true);
    size = occupied(constraints, padded.size);
    final children = <RenderBox>[];
    flow!.visitChildren((child) => children.add(child as RenderBox));
    for (
      var child = childAfter(padded);
      child != null;
      child = childAfter(child)
    ) {
      RenderStack.layoutPositionedChild(
        child,
        child.parentData! as StackParentData,
        size,
        Alignment.topLeft,
      );
      children.add(child);
    }
    layers = [for (final index in order) children[index]];
  }

  // Enter the real flow render object so its paint lifecycle stays intact.
  @override
  void paintStack(PaintingContext context, Offset offset) =>
      context.paintChild(firstChild!, offset);

  void paintLayers(PaintingContext context, Offset offset) {
    for (final child in layers) {
      context.paintChild(child, offset + layerOffset(child));
    }
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) {
    for (final child in layers.reversed) {
      if (result.addWithPaintOffset(
        offset: layerOffset(child),
        position: position,
        hitTest: (result, local) => child.hitTest(result, position: local),
      ))
        return true;
    }
    return false;
  }
}`;
