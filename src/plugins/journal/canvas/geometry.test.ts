import {
  PAGE_MARGIN,
  applyPinch,
  clampFrame,
  clampItem,
  contentBottom,
  freeSpot,
  fullyInside,
  itemAt,
  newFramePosition,
  overlaps,
  pageHeight,
  rotatedBounds,
} from "./geometry";
import type { Transform } from "./types";

const t = (o: Partial<Transform> = {}): Transform => ({
  x: 0,
  y: 0,
  w: 0.2,
  h: 0.1,
  rotation: 0,
  font: null,
  ...o,
});

describe("rotatedBounds", () => {
  it("rotates about the centre", () => {
    const b = rotatedBounds(t({ rotation: 90 }));
    expect(b.x).toBeCloseTo(0.05);
    expect(b.y).toBeCloseTo(-0.05);
    expect(b.w).toBeCloseTo(0.1);
    expect(b.h).toBeCloseTo(0.2);
  });
  it("returns the rect unchanged at rotation 0", () => {
    expect(rotatedBounds(t({ x: 0.1, y: 0.2 }))).toEqual({ x: 0.1, y: 0.2, w: 0.2, h: 0.1 });
  });
});

describe("fullyInside", () => {
  const frame = { x: 0, y: 0, w: 0.5, h: 0.5 };
  it("is inside when unrotated and within", () => {
    expect(fullyInside(t({ x: 0.1, y: 0.1 }), frame)).toBe(true);
  });
  it("uses rotated bounds", () => {
    const sq = { w: 0.2, h: 0.2, x: 0.28, y: 0.1 };
    expect(fullyInside(t(sq), frame)).toBe(true);
    expect(fullyInside(t({ ...sq, rotation: 45 }), frame)).toBe(false);
  });
});

describe("overlaps", () => {
  const r = { x: 0, y: 1, w: 0.5, h: 0.5 };
  it("is true for a shared area and false for a gap or a shared edge only", () => {
    expect(overlaps(t({ x: 0.4, y: 1.45 }), r)).toBe(true);
    expect(overlaps(t({ x: 0.1, y: 1.6 }), r)).toBe(false);
    expect(overlaps(t({ x: 0.1, y: 1.5 }), r)).toBe(false);
    expect(overlaps(t({ x: 0.6, y: 1.1 }), r)).toBe(false);
  });
  it("uses rotated bounds", () => {
    // 0.4 × 0.1 centred at y 0.91 (ending at 0.96); turned 90° it spans y 0.71–1.11.
    const long = t({ x: 0.1, y: 0.86, w: 0.4, h: 0.1 });
    expect(overlaps(long, r)).toBe(false);
    expect(overlaps({ ...long, rotation: 90 }, r)).toBe(true);
  });
});

describe("clampItem", () => {
  it("caps w and scales h and font", () => {
    const c = clampItem(t({ w: 2, h: 1, font: 0.1, x: 0 }));
    expect(c.w).toBeCloseTo(1.2);
    expect(c.h).toBeCloseTo(0.6);
    expect(c.font).toBeCloseTo(0.06);
  });
  it("keeps the centre x within the page", () => {
    const c = clampItem(t({ x: 1.5 }));
    expect(c.x + c.w / 2).toBeCloseTo(1);
  });
  it("keeps y at or below 0", () => {
    expect(clampItem(t({ y: -0.3 })).y).toBe(0);
  });
  it("normalises rotation", () => {
    expect(clampItem(t({ rotation: 270 })).rotation).toBe(-90);
    expect(clampItem(t({ rotation: -180 })).rotation).toBe(180);
  });
  it("normalises a full negative turn to +0, never -0", () => {
    expect(Object.is(clampItem(t({ rotation: -360 })).rotation, 0)).toBe(true);
    expect(Object.is(clampItem(t({ rotation: -0 })).rotation, 0)).toBe(true);
  });
});

describe("clampFrame", () => {
  it("clamps width, x and height", () => {
    expect(clampFrame({ x: 0, y: 0, w: 0.1, h: 0.5 }).w).toBe(0.3);
    expect(clampFrame({ x: 0.9, y: 0, w: 0.5, h: 0.5 }).x).toBeCloseTo(0.5);
    expect(clampFrame({ x: 0, y: 0, w: 0.5, h: 0.05 }).h).toBe(0.15);
  });
});

describe("applyPinch", () => {
  it("doubles size about the centre", () => {
    const a = t({ x: 0.4, y: 0.4, font: 0.04 });
    const b = applyPinch(a, 2);
    expect(b.w).toBeCloseTo(0.4);
    expect(b.h).toBeCloseTo(0.2);
    expect(b.font).toBeCloseTo(0.08);
    expect(b.x + b.w / 2).toBeCloseTo(0.5);
    expect(b.y + b.h / 2).toBeCloseTo(0.45);
  });
  it("stops at the minimum width", () => {
    expect(applyPinch(t({ x: 0.4, y: 0.4 }), 0.01).w).toBeCloseTo(0.08);
  });
});

describe("newFramePosition", () => {
  it("starts at the margin on an empty page", () => {
    expect(newFramePosition([], [])).toEqual({ x: 0.04, y: 0.04 });
  });
  it("goes below the lowest frame or item", () => {
    const p = newFramePosition([{ x: 0.04, y: 0.04, w: 0.92, h: 0.76 }], [t({ y: 1, h: 0.1 })]);
    expect(p.x).toBe(0.04);
    expect(p.y).toBeCloseTo(1.16);
  });
});

describe("freeSpot", () => {
  const frame = { x: 0.04, y: 0.04, w: 0.92, h: 0.6 };
  const size = { w: 0.3, h: 0.1 };
  it("returns the top-left plus margin in an empty frame", () => {
    const s = freeSpot(frame, [], size);
    expect(s.x).toBeCloseTo(frame.x + PAGE_MARGIN);
    expect(s.y).toBeCloseTo(frame.y + PAGE_MARGIN);
  });
  it("avoids occupied rects", () => {
    const first = freeSpot(frame, [], size);
    const occ = [{ ...first, ...size }];
    const s = freeSpot(frame, occ, size);
    const overlap =
      s.x < first.x + size.w && s.x + size.w > first.x && s.y < first.y + size.h && s.y + size.h > first.y;
    expect(overlap).toBe(false);
  });
  it("falls below the lowest rect when nothing fits", () => {
    const occ = [{ x: frame.x, y: frame.y, w: frame.w, h: frame.h }];
    const s = freeSpot(frame, occ, size);
    expect(s.x).toBeCloseTo(frame.x + PAGE_MARGIN);
    expect(s.y).toBeCloseTo(frame.y + frame.h + 0.02);
  });
});

describe("contentBottom / pageHeight", () => {
  it("takes the lowest bottom", () => {
    expect(contentBottom([], [])).toBe(0);
    expect(contentBottom([{ x: 0, y: 0, w: 1, h: 0.8 }], [t({ y: 1, h: 0.1 })])).toBeCloseTo(1.1);
  });
  it("pads half a viewport", () => {
    expect(pageHeight(0.3, 2)).toBe(2);
    expect(pageHeight(3, 2)).toBe(4);
  });
});

describe("itemAt", () => {
  const item = (id: string, z: number, o: Partial<Transform> = {}, hidden = false) => ({ ...t(o), id, z, hidden });

  it("returns the topmost item under the point", () => {
    const lower = item("lower", 1, { x: 0.1, y: 0.1 });
    const upper = item("upper", 2, { x: 0.15, y: 0.1 });
    expect(itemAt([upper, lower], { x: 0.2, y: 0.15 })?.id).toBe("upper");
    expect(itemAt([lower, upper], { x: 0.12, y: 0.15 })?.id).toBe("lower");
  });

  it("uses the rotated bounds", () => {
    // 0.2 x 0.1 at (0.1, 0.1), turned 90°: its bounds run y 0.05..0.25, x 0.15..0.25.
    const turned = item("turned", 1, { x: 0.1, y: 0.1, rotation: 90 });
    expect(itemAt([turned], { x: 0.2, y: 0.07 })?.id).toBe("turned");
    expect(itemAt([turned], { x: 0.12, y: 0.15 })).toBeUndefined();
  });

  it("skips hidden items and finds nothing on empty paper", () => {
    const hidden = item("hidden", 5, { x: 0.1, y: 0.1 }, true);
    const shown = item("shown", 1, { x: 0.1, y: 0.1 });
    expect(itemAt([hidden, shown], { x: 0.15, y: 0.15 })?.id).toBe("shown");
    expect(itemAt([shown], { x: 0.8, y: 0.8 })).toBeUndefined();
  });
});
