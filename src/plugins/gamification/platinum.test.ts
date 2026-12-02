import type { AchievementDef } from "@/core/rewards/types";
import { inWindow, platinumDue } from "./platinum";

const def = (id: string, hidden?: boolean): AchievementDef => ({
  id, title: id, description: "", icon: "x", tier: "bronze", hidden, measure: "m", target: 1,
});

describe("platinumDue", () => {
  it("ignores hidden ones", () => {
    expect(platinumDue([def("a"), def("h", true)], new Set(["a"]))).toBe(true);
  });
  it("false with only hidden or none", () => {
    expect(platinumDue([def("h", true)], new Set(["h"]))).toBe(false);
    expect(platinumDue([], new Set())).toBe(false);
  });
  it("false when a visible is missing", () => {
    expect(platinumDue([def("a"), def("b")], new Set(["a"]))).toBe(false);
  });
});

describe("inWindow", () => {
  it("checks the 7-day window", () => {
    expect(inWindow("2026-11-25", "2026-12-01", 7)).toBe(true);
    expect(inWindow("2026-11-24", "2026-12-01", 7)).toBe(false);
    expect(inWindow("2020-01-01", "2026-12-01")).toBe(true);
  });
});
