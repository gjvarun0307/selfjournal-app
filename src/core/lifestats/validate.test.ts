import { validateLifeStats } from "./validate";
import type { LifeStatsContribution, StatAction } from "./types";

const action = (over: Partial<StatAction> = {}): StatAction => ({
  id: "a.tick", event: "test.ping" as never, points: 10,
  target: () => "t", key: () => "k", day: () => "2026-01-01" as never, ...over,
});
const contribution = (over: Partial<LifeStatsContribution> = {}): LifeStatsContribution => ({
  actions: [action()],
  targets: async () => [],
  ...over,
});

describe("validateLifeStats", () => {
  it("accepts a valid contribution", () => {
    expect(() => validateLifeStats("a", contribution())).not.toThrow();
  });
  it("rejects an action id without the plugin prefix", () => {
    expect(() => validateLifeStats("a", contribution({ actions: [action({ id: "b.tick" })] }))).toThrow(/a\./);
  });
  it("rejects duplicate action ids", () => {
    expect(() => validateLifeStats("a", contribution({ actions: [action(), action()] }))).toThrow(/Duplicate/);
  });
  it("rejects points that are not a positive integer", () => {
    for (const points of [0, -1, 1.5, NaN]) {
      expect(() => validateLifeStats("a", contribution({ actions: [action({ points })] }))).toThrow(/points/);
    }
  });
});
