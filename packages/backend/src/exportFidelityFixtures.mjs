// Live reads and a plain REST snapshot exercise the production normalization boundary.
function live(document) {
  const { x, y, width, height } = document.absoluteBoundingBox;
  return {
    ...document,
    width,
    height,
    absoluteTransform: [
      [1, 0, x],
      [0, 1, y],
    ],
    exportAsync: async () => ({ document: structuredClone(document) }),
    ...(document.children && { children: document.children.map(live) }),
  };
}

function solid(r, g, b, opacity = 1) {
  return { type: "SOLID", color: { r, g, b }, opacity };
}

export function maskFixture() {
  const bounds = { x: 0, y: 0, width: 100, height: 40 };
  return live({
    id: "mask-frame",
    name: "Masked card",
    type: "FRAME",
    layoutMode: "NONE",
    absoluteBoundingBox: bounds,
    children: [
      {
        id: "mask",
        name: "Cutout mask",
        type: "VECTOR",
        isMask: true,
        maskType: "ALPHA",
        absoluteBoundingBox: bounds,
        fills: [solid(0, 0, 0, 0.5)],
        vectorPaths: [
          {
            windingRule: "EVENODD",
            data: "M 0 0 L 100 0 L 100 40 L 0 40 Z M 30 10 L 70 10 L 70 30 L 30 30 Z",
          },
        ],
      },
      {
        id: "red",
        name: "Masked red",
        type: "RECTANGLE",
        absoluteBoundingBox: bounds,
        fills: [solid(1, 0, 0)],
      },
      {
        id: "boundary",
        name: "Clip boundary",
        type: "FRAME",
        clipsContent: true,
        layoutMode: "NONE",
        absoluteBoundingBox: { x: 80, y: 0, width: 20, height: 5 },
        fills: [solid(0, 0, 1)],
        children: [
          {
            id: "boundary-child",
            name: "Child",
            type: "RECTANGLE",
            absoluteBoundingBox: { x: 80, y: 0, width: 1, height: 1 },
          },
        ],
      },
    ],
  });
}

export function overlayGridFixture() {
  const cell = (index) => ({
    id: `cell-${index}`,
    name: "Cell",
    type: "RECTANGLE",
    absoluteBoundingBox: { x: 10 + index * 20, y: 4, width: 15, height: 10 },
    fills: [solid(0, 0, 1)],
  });
  const document = {
    id: "badged-grid",
    name: "Badged grid",
    type: "FRAME",
    layoutMode: "GRID",
    layoutSizingHorizontal: "FILL",
    paddingLeft: 10,
    paddingRight: 20,
    paddingTop: 4,
    paddingBottom: 6,
    absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 40 },
    children: [
      cell(0),
      {
        id: "badge",
        name: "Grid badge",
        type: "RECTANGLE",
        layoutPositioning: "ABSOLUTE",
        constraints: { horizontal: "SCALE", vertical: "MAX" },
        absoluteBoundingBox: { x: 30, y: 13, width: 36, height: 12 },
        fills: [solid(1, 0, 0)],
      },
      cell(1),
    ],
  };
  const frame = live(document);
  return {
    ...frame,
    gridItemsPositioning: "MANUAL",
    gridColumnSizes: [
      { type: "FIXED", value: 20 },
      { type: "FIXED", value: 20 },
    ],
    gridRowSizes: [{ type: "FIXED", value: 20 }],
    gridColumnGap: 0,
    gridRowGap: 0,
    children: frame.children.map((child, index) =>
      child.id === "badge"
        ? child
        : {
            ...child,
            gridRowAnchorIndex: 0,
            gridColumnAnchorIndex: index === 0 ? 0 : 1,
            gridRowSpan: 1,
            gridColumnSpan: 1,
            gridChildHorizontalAlign: "MIN",
            gridChildVerticalAlign: "MIN",
          },
    ),
  };
}

export function cappedOverlayFixture() {
  const tile = (id, color) => ({
    id,
    name: id,
    type: "RECTANGLE",
    layoutSizingHorizontal: "FILL",
    absoluteBoundingBox: { x: 0, y: 0, width: 40, height: 20 },
    fills: [color],
  });
  return live({
    type: "FRAME",
    id: "capped-row",
    name: "Capped row",
    layoutMode: "HORIZONTAL",
    layoutSizingHorizontal: "FILL",
    itemReverseZIndex: true,
    itemSpacing: -10,
    counterAxisAlignItems: "CENTER",
    absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 40 },
    children: [
      { ...tile("capped", solid(1, 0, 0)), maxWidth: 40 },
      {
        ...tile("overlay", solid(0, 1, 0)),
        layoutPositioning: "ABSOLUTE",
        layoutSizingHorizontal: "FIXED",
      },
      tile("remaining", solid(0, 0, 1)),
      {
        id: "omitted",
        name: "Omitted",
        type: "WIDGET",
        absoluteBoundingBox: { x: 0, y: 0, width: 50, height: 20 },
      },
    ],
  });
}
