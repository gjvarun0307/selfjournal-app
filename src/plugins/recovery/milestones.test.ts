import { dueMilestoneSheet, reachedMilestones } from "./milestones";
import type { Behaviour } from "./types";

const START = "2026-01-31";

function behaviour(over: Partial<Behaviour> = {}): Behaviour {
  return {
    id: "b1",
    name: "Alcohol",
    emoji: "🍷",
    startedOn: START,
    history: null,
    createdOn: START,
    cleanEmittedThrough: null,
    archivedAt: null,
    position: 0,
    wins: [],
    ...over,
  };
}

describe("reachedMilestones", () => {
  it("has none before the first week", () => {
    expect(reachedMilestones(START, "2026-02-05")).toEqual([]);
  });

  it("lists every milestone reached, in order, with its day count", () => {
    expect(reachedMilestones(START, "2027-01-31")).toEqual([
      { key: "7d", day: "2026-02-06", days: 7 },
      { key: "30d", day: "2026-03-01", days: 30 },
      { key: "90d", day: "2026-04-30", days: 90 },
      { key: "6m", day: "2026-07-31", days: 182 },
      { key: "1y", day: "2027-01-31", days: 366 },
    ]);
  });

  it("keeps going yearly", () => {
    const keys = reachedMilestones("2020-03-10", "2026-12-01").map((m) => m.key);
    expect(keys).toEqual(["7d", "30d", "90d", "6m", "1y", "2y", "3y", "4y", "5y", "6y"]);
  });

  it("clamps a month-end anniversary", () => {
    const sixMonths = reachedMilestones("2026-08-31", "2027-03-01").find((m) => m.key === "6m");
    expect(sixMonths?.day).toBe("2027-02-28");
  });
});

describe("dueMilestoneSheet", () => {
  it("offers the milestone within 7 days after it", () => {
    expect(dueMilestoneSheet(behaviour(), "2026-03-05", new Set())?.key).toBe("30d");
    expect(dueMilestoneSheet(behaviour(), "2026-03-08", new Set())?.key).toBe("30d");
    expect(dueMilestoneSheet(behaviour(), "2026-03-01", new Set())).toEqual({ key: "30d", day: "2026-03-01", days: 30 });
  });

  it("skips it quietly after 7 days", () => {
    expect(dueMilestoneSheet(behaviour(), "2026-03-09", new Set())).toBeNull();
  });

  it("skips milestones from before the behaviour was added", () => {
    expect(dueMilestoneSheet(behaviour({ createdOn: "2026-03-02" }), "2026-03-05", new Set())).toBeNull();
  });

  it("shows each milestone once", () => {
    expect(dueMilestoneSheet(behaviour(), "2026-03-05", new Set(["30d"]))).toBeNull();
  });

  it("has nothing between milestones", () => {
    expect(dueMilestoneSheet(behaviour(), "2026-02-20", new Set())).toBeNull();
  });
});
