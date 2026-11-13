import type { Frequency } from "./types";
import { anniversaryDue, chooseCelebration, MILESTONES } from "./celebration";

const DAILY: Frequency = { kind: "daily" };
const base = {
  totalDays: 10,
  startedOn: "2026-11-01",
  today: "2026-11-13",
  previousCheckDay: "2026-11-12" as string | null,
  pausedDaysBetween: 0,
  frequency: DAILY,
  shownAnniversaries: [] as string[],
};

describe("MILESTONES", () => {
  it("is the user's list", () => {
    expect(MILESTONES).toEqual([3, 7, 15, 30, 60, 120, 180, 365]);
  });
});

describe("anniversaryDue", () => {
  it("returns the anniversary reached today", () => {
    expect(anniversaryDue("2026-08-13", "2026-11-13", [])).toBe("3m");
  });

  it("returns null once that anniversary was shown", () => {
    expect(anniversaryDue("2026-08-13", "2026-11-13", ["3m"])).toBeNull();
  });

  it("returns only the latest one passed during a long gap", () => {
    expect(anniversaryDue("2025-01-31", "2026-03-01", [])).toBe("1y");
  });

  it("returns null before the first month", () => {
    expect(anniversaryDue("2026-10-20", "2026-11-13", [])).toBeNull();
  });

  it("counts years after the first", () => {
    expect(anniversaryDue("2023-11-13", "2026-11-13", ["1y", "2y"])).toBe("3y");
  });
});

describe("chooseCelebration", () => {
  it("celebrates a milestone total", () => {
    expect(chooseCelebration({ ...base, totalDays: 3 })).toEqual({ kind: "milestone", days: 3 });
  });

  it("does not treat other totals as milestones", () => {
    expect(chooseCelebration({ ...base, totalDays: 4 })).toEqual({ kind: "encourage" });
  });

  it("shows a due anniversary", () => {
    expect(chooseCelebration({ ...base, startedOn: "2026-08-13" })).toEqual({ kind: "anniversary", key: "3m" });
  });

  it("marks the very first check", () => {
    expect(chooseCelebration({ ...base, totalDays: 1, previousCheckDay: null })).toEqual({ kind: "first" });
  });

  it("welcomes a daily habit back after 7 days", () => {
    expect(chooseCelebration({ ...base, previousCheckDay: "2026-11-06" })).toEqual({ kind: "welcomeBack" });
    expect(chooseCelebration({ ...base, previousCheckDay: "2026-11-07" })).toEqual({ kind: "encourage" });
  });

  it("welcomes a once-a-week habit back only after 14 days", () => {
    const weekly: Frequency = { kind: "weekly", target: 1 };
    expect(chooseCelebration({ ...base, frequency: weekly, previousCheckDay: "2026-11-06" })).toEqual({
      kind: "encourage",
    });
    expect(chooseCelebration({ ...base, frequency: weekly, previousCheckDay: "2026-10-30" })).toEqual({
      kind: "welcomeBack",
    });
  });

  it("does not count paused days towards the gap", () => {
    expect(chooseCelebration({ ...base, previousCheckDay: "2026-11-03", pausedDaysBetween: 4 })).toEqual({
      kind: "encourage",
    });
  });

  it("prefers a milestone over an anniversary on the same tick", () => {
    expect(chooseCelebration({ ...base, totalDays: 30, startedOn: "2026-08-13" })).toEqual({
      kind: "milestone",
      days: 30,
    });
  });
});
