import { tapePath } from "./tape-path";

const points = (d: string) =>
  d
    .replace(/^M/, "")
    .replace(/ Z$/, "")
    .split(" L")
    .map((p) => p.split(" ").map(Number) as [number, number]);

describe("tapePath", () => {
  it("starts with M, ends with Z, stays inside 0…w × 0…h, has 2 × teeth points on each short end", () => {
    const w = 144;
    const h = 26;
    const d = tapePath(w, h);
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    const pts = points(d);
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(w);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(h);
    }
    expect(pts).toHaveLength(16);
    expect(pts.filter(([x]) => x < w / 2)).toHaveLength(8);
    expect(pts.filter(([x]) => x > w / 2)).toHaveLength(8);
  });

  it("honours the teeth count", () => {
    expect(points(tapePath(100, 20, 2))).toHaveLength(8);
  });
});
