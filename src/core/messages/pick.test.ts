import { pickIndex } from "./pick";

describe("pickIndex", () => {
  it("never repeats the last index", () => {
    for (let i = 0; i < 1000; i++) {
      const last = i % 12;
      const got = pickIndex(12, last, Math.random);
      expect(got).not.toBe(last);
      expect(got).toBeGreaterThanOrEqual(0);
      expect(got).toBeLessThan(12);
    }
  });

  it("can reach every other index", () => {
    const seen = new Set<number>();
    for (let k = 0; k < 11; k++) seen.add(pickIndex(12, 5, () => k / 11));
    expect([...seen].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11]);
  });

  it("stays in range when random returns its top edge", () => {
    expect(pickIndex(12, null, () => 0.9999999999)).toBe(11);
    expect(pickIndex(12, 11, () => 0.9999999999)).toBe(10);
  });

  it("returns 0 for a pool of one", () => {
    expect(pickIndex(1, 0, Math.random)).toBe(0);
  });
});
