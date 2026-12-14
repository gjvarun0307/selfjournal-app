import { seededRandom } from "./rng";

const take = (r: () => number, n: number) => Array.from({ length: n }, () => r());

describe("seededRandom", () => {
  it("same seed gives the same sequence", () => {
    expect(take(seededRandom("entry-1"), 20)).toEqual(take(seededRandom("entry-1"), 20));
  });
  it("different seeds differ", () => {
    expect(take(seededRandom("entry-1"), 5)).not.toEqual(take(seededRandom("entry-2"), 5));
  });
  it("values in [0, 1)", () => {
    for (const v of take(seededRandom("range"), 2000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
