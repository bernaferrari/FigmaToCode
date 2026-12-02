import type { CornerRadius } from "types";
import { numberToFixedString as num } from "../../common/numToAutoFixed";

export function swiftuiRoundedRectangle(radius: CornerRadius): string {
  if ("all" in radius) {
    return radius.all > 0
      ? `RoundedRectangle(cornerRadius: ${num(radius.all)})`
      : "";
  }
  return `FigmaRoundedRectangle(topLeft: ${num(radius.topLeft)}, topRight: ${num(radius.topRight)}, bottomRight: ${num(radius.bottomRight)}, bottomLeft: ${num(radius.bottomLeft)})`;
}

// Physical corners preserve Figma's geometry in either layout direction.
export const swiftRoundedRectangleSource = `struct FigmaRoundedRectangle: InsettableShape {
  var topLeft: CGFloat
  var topRight: CGFloat
  var bottomRight: CGFloat
  var bottomLeft: CGFloat
  var insetAmount: CGFloat = 0

  func inset(by amount: CGFloat) -> Self {
    var shape = self
    shape.insetAmount += amount
    return shape
  }

  func path(in bounds: CGRect) -> Path {
    let rect = bounds.insetBy(dx: insetAmount, dy: insetAmount)
    guard !rect.isEmpty else { return Path() }

    func adjusted(_ radius: CGFloat) -> CGFloat {
      radius > 0 ? max(0, radius - insetAmount) : 0
    }
    let tl = adjusted(topLeft)
    let tr = adjusted(topRight)
    let br = adjusted(bottomRight)
    let bl = adjusted(bottomLeft)

    // Reduce all four radii together if adjacent corners would overlap.
    func limit(_ available: CGFloat, _ total: CGFloat) -> CGFloat {
      total > 0 ? available / total : 1
    }
    let scale = min(1, limit(rect.width, tl + tr), limit(rect.width, bl + br),
                    limit(rect.height, tl + bl), limit(rect.height, tr + br))

    let upperLeft = CGPoint(x: rect.minX, y: rect.minY)
    let upperRight = CGPoint(x: rect.maxX, y: rect.minY)
    let lowerRight = CGPoint(x: rect.maxX, y: rect.maxY)
    let lowerLeft = CGPoint(x: rect.minX, y: rect.maxY)

    var path = Path()
    func turn(at corner: CGPoint, toward next: CGPoint, radius: CGFloat) {
      if radius > 0 {
        path.addArc(tangent1End: corner, tangent2End: next, radius: radius * scale)
      } else {
        path.addLine(to: corner)
      }
    }

    path.move(to: CGPoint(x: rect.minX + tl * scale, y: rect.minY))
    turn(at: upperRight, toward: lowerRight, radius: tr)
    turn(at: lowerRight, toward: lowerLeft, radius: br)
    turn(at: lowerLeft, toward: upperLeft, radius: bl)
    turn(at: upperLeft, toward: upperRight, radius: tl)
    path.closeSubpath()
    return path
  }
}`;
