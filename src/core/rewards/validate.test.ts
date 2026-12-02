import { validateRewards } from "./validate";
import type { AchievementDef, RewardsContribution } from "./types";

const ach = (over: Partial<AchievementDef> = {}): AchievementDef => ({
  id: "a.first", title: "First", description: "d", icon: "🌱", tier: "bronze", measure: "count", target: 1, ...over,
});
const rewards = (over: Partial<RewardsContribution> = {}): RewardsContribution => ({
  xp: [{ id: "a.done", event: "test.ping" as never, xp: 10, key: () => "k" }],
  achievements: [ach()],
  measure: async () => ({}),
  ...over,
});

describe("validateRewards", () => {
  it("accepts a valid contribution", () => {
    expect(() => validateRewards("a", rewards())).not.toThrow();
  });
  it("rejects an xp rule id without the plugin prefix", () => {
    expect(() => validateRewards("a", rewards({ xp: [{ id: "b.done", event: "x" as never, xp: 1, key: () => "" }] }))).toThrow(/a\./);
  });
  it("rejects an achievement id without the plugin prefix", () => {
    expect(() => validateRewards("a", rewards({ achievements: [ach({ id: "b.first" })] }))).toThrow(/a\./);
  });
  it("rejects duplicate ids", () => {
    expect(() => validateRewards("a", rewards({ achievements: [ach(), ach()] }))).toThrow(/Duplicate/);
    const r = { id: "a.done", event: "x" as never, xp: 1, key: () => "" };
    expect(() => validateRewards("a", rewards({ xp: [r, r] }))).toThrow(/Duplicate/);
  });
  it("rejects a declared platinum id", () => {
    expect(() => validateRewards("a", rewards({ achievements: [ach({ id: "a.platinum" })] }))).toThrow(/platinum/);
  });
  it("rejects xp that is not a positive integer", () => {
    for (const xp of [0, -5, 1.5]) {
      expect(() => validateRewards("a", rewards({ xp: [{ id: "a.done", event: "x" as never, xp, key: () => "" }] }))).toThrow(/xp/);
    }
  });
  it("rejects a target that is not a positive integer", () => {
    for (const target of [0, -1, 2.5]) {
      expect(() => validateRewards("a", rewards({ achievements: [ach({ target })] }))).toThrow(/target/);
    }
  });
  it("rejects an empty measure", () => {
    expect(() => validateRewards("a", rewards({ achievements: [ach({ measure: "" })] }))).toThrow(/measure/);
  });
});
