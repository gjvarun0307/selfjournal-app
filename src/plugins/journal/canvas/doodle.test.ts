import { DOODLE_TOLERANCE, MAX_DOODLE_POINTS, parseDoodle, strokePath, thin, toDoodle } from "./doodle";

describe("thin", () => {
  it("a straight line keeps its two ends", () => {
    expect(thin([0, 0, 0.1, 0.1, 0.2, 0.2, 0.3, 0.3], DOODLE_TOLERANCE)).toEqual([0, 0, 0.3, 0.3]);
  });
  it("a corner beyond tolerance is kept", () => {
    expect(thin([0, 0, 0.2, 0, 0.2, 0.2], DOODLE_TOLERANCE)).toEqual([0, 0, 0.2, 0, 0.2, 0.2]);
  });
  it("2 points or fewer are returned as is", () => {
    expect(thin([0.1, 0.2], 0.01)).toEqual([0.1, 0.2]);
    expect(thin([0.1, 0.2, 0.3, 0.4], 0.01)).toEqual([0.1, 0.2, 0.3, 0.4]);
  });
});

describe("toDoodle", () => {
  it("box is the bounds padded by half the widest pen, points 0–1 inside it, size = width / box w", () => {
    const r = toDoodle([
      { pen: "ink", width: 0.012, pts: [0.2, 0.3, 0.4, 0.3] },
      { pen: "blue", width: 0.024, pts: [0.2, 0.5, 0.4, 0.5] },
    ])!;
    expect(r.box.x).toBeCloseTo(0.188, 9);
    expect(r.box.y).toBeCloseTo(0.288, 9);
    expect(r.box.w).toBeCloseTo(0.224, 9);
    expect(r.box.h).toBeCloseTo(0.224, 9);
    const s0 = r.body.strokes[0];
    expect(s0.pts[0]).toBeCloseTo(0.012 / 0.224, 9);
    expect(s0.pts[1]).toBeCloseTo(0.012 / 0.224, 9);
    expect(s0.size).toBeCloseTo(0.012 / 0.224, 9);
    expect(r.body.strokes[1].pen).toBe("blue");
    const all = r.body.strokes.flatMap((s) => s.pts);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...all)).toBeLessThanOrEqual(1);
  });
  it("null for no strokes or only empty strokes", () => {
    expect(toDoodle([])).toBeNull();
    expect(toDoodle([{ pen: "ink", width: 0.012, pts: [] }])).toBeNull();
  });
  it("a dot keeps its drawn size", () => {
    const r = toDoodle([{ pen: "ink", width: 0.012, pts: [0.5, 0.5] }])!;
    expect(r.box.w).toBeCloseTo(0.08, 9);
    expect(r.box.h).toBeCloseTo(0.012, 9);
    expect(r.body.strokes[0].size * r.box.w).toBeCloseTo(0.012, 9);
    expect(r.box.x + r.box.w / 2).toBeCloseTo(0.5, 9);
    expect(r.body.strokes[0].pts[0]).toBeCloseTo(0.5, 9);
  });
  it("total points capped at MAX_DOODLE_POINTS", () => {
    const zig = (n: number) => Array.from({ length: n * 2 }, (_, i) => (i % 4 < 2 ? 0.1 : 0.5) + (i % 2 ? 0 : i * 1e-5));
    const r = toDoodle([
      { pen: "ink", width: 0.012, pts: zig(3000) },
      { pen: "ink", width: 0.012, pts: zig(3000) },
      { pen: "ink", width: 0.012, pts: zig(10) },
    ])!;
    const total = r.body.strokes.reduce((n, s) => n + s.pts.length / 2, 0);
    expect(total).toBeLessThanOrEqual(MAX_DOODLE_POINTS);
    expect(total).toBeGreaterThan(0);
  });
});

describe("parseDoodle", () => {
  it("round-trips toDoodle's body", () => {
    const { body } = toDoodle([{ pen: "plum", width: 0.006, pts: [0.1, 0.1, 0.3, 0.4, 0.5, 0.1] }])!;
    expect(parseDoodle(JSON.stringify(body))).toEqual(body);
  });
  it("null for a body with more than MAX_DOODLE_POINTS points in all, and accepts exactly the cap", () => {
    const stroke = (n: number) => ({ pen: "ink", size: 0.1, pts: Array.from({ length: n * 2 }, (_, i) => (i % 7) / 7) });
    const body = (strokes: unknown[]) => JSON.stringify({ v: 1, strokes });
    expect(parseDoodle(body([stroke(MAX_DOODLE_POINTS)]))).not.toBeNull();
    expect(parseDoodle(body([stroke(MAX_DOODLE_POINTS + 1)]))).toBeNull();
    expect(parseDoodle(body([stroke(MAX_DOODLE_POINTS / 2), stroke(MAX_DOODLE_POINTS / 2 + 1)]))).toBeNull();
  });
  it("null for bad JSON, v 2, a stroke with an odd number of coordinates, an unknown pen", () => {
    const ok = { pen: "ink", size: 0.1, pts: [0, 0, 1, 1] };
    expect(parseDoodle("{nope")).toBeNull();
    expect(parseDoodle(null)).toBeNull();
    expect(parseDoodle(JSON.stringify({ v: 2, strokes: [ok] }))).toBeNull();
    expect(parseDoodle(JSON.stringify({ v: 1, strokes: [{ ...ok, pts: [0, 0, 1] }] }))).toBeNull();
    expect(parseDoodle(JSON.stringify({ v: 1, strokes: [{ ...ok, pen: "red" }] }))).toBeNull();
    expect(parseDoodle(JSON.stringify({ v: 1, strokes: [{ ...ok, size: 0 }] }))).toBeNull();
    expect(parseDoodle(JSON.stringify({ v: 1, strokes: "x" }))).toBeNull();
    expect(parseDoodle("null")).toBeNull();
  });
});

describe("strokePath", () => {
  it("starts with M at the first point scaled to px", () => {
    expect(strokePath([0.5, 0.25, 1, 1], 200, 100).startsWith("M 100 25")).toBe(true);
  });
  it("a single point draws a dot path", () => {
    expect(strokePath([0.5, 0.5], 100, 100)).toBe("M 50 50 L 50 50");
  });
  it("curves through midpoints and ends at the last point", () => {
    expect(strokePath([0, 0, 0.5, 0.5, 1, 0], 100, 100)).toBe("M 0 0 Q 50 50 75 25 L 100 0");
  });
});
