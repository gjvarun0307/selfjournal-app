import { levelFor, tierXp, xpForLevel } from "./levels";

describe("levels", () => {
  it("xpForLevel", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(50);
  });
  it("levelFor", () => {
    expect(levelFor(0)).toEqual({ level: 1, floor: 0, next: 50 });
    expect(levelFor(49).level).toBe(1);
    expect(levelFor(50).level).toBe(2);
    expect(levelFor(150).level).toBe(3);
    expect(levelFor(2250).level).toBe(10);
    expect(levelFor(9500).level).toBe(20);
    expect(levelFor(150)).toEqual({ level: 3, floor: 150, next: 300 });
  });
  it("tierXp", () => {
    expect(tierXp).toEqual({ bronze: 20, silver: 50, gold: 100, platinum: 300 });
  });
});
