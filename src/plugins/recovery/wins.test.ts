import type { Behaviour, Win, WinRate } from "./types";
import { cleanDaysToEmit, dayCount, winTotal } from "./wins";

const TODAY = "2026-12-01";
const START = "2026-11-01";
const NONE: ReadonlySet<string> = new Set();

function win(rates: WinRate[], per: Win["per"] = "day"): Win {
  return { id: "w1", position: 0, kind: "money", unit: "₹", object: "saved", per, rates };
}

function behaviour(over: Partial<Behaviour> = {}): Behaviour {
  return {
    id: "b1",
    name: "Alcohol",
    emoji: "🍷",
    startedOn: START,
    history: null,
    createdOn: "2026-11-28",
    cleanEmittedThrough: null,
    archivedAt: null,
    position: 0,
    wins: [],
    ...over,
  };
}

describe("dayCount", () => {
  it("reads 1 on the start date", () => {
    expect(dayCount(TODAY, TODAY)).toBe(1);
  });

  it("counts both ends", () => {
    expect(dayCount(START, TODAY)).toBe(31);
  });
});

describe("winTotal", () => {
  const daily = win([{ effectiveFrom: null, amount: 100 }]);

  it("adds every day from the start through today", () => {
    expect(winTotal(daily, START, NONE, TODAY)).toBe(3100);
  });

  it("takes one day's worth off for a slip", () => {
    expect(winTotal(daily, START, new Set(["2026-11-10"]), TODAY)).toBe(3000);
  });

  it("takes a day off only once however it is listed", () => {
    expect(winTotal(daily, START, new Set(["2026-11-10", "2026-11-10"]), TODAY)).toBe(3000);
  });

  it("ignores a slip before the start date", () => {
    expect(winTotal(daily, START, new Set(["2026-10-30"]), TODAY)).toBe(3100);
  });

  it("does not count today when today is a slip", () => {
    expect(winTotal(daily, START, new Set([TODAY]), TODAY)).toBe(3000);
  });

  it("accrues a seventh of a weekly amount per day", () => {
    const weekly = win([{ effectiveFrom: null, amount: 100 }], "week");
    expect(winTotal(weekly, "2026-11-25", NONE, TODAY)).toBe(100);
    expect(winTotal(weekly, "2026-11-25", new Set(["2026-11-27"]), TODAY)).toBeCloseTo(600 / 7, 10);
  });

  it("keeps the past at the old rate after a rate change", () => {
    const changed = win([
      { effectiveFrom: null, amount: 100 },
      { effectiveFrom: "2026-11-21", amount: 200 },
    ]);
    expect(winTotal(changed, START, NONE, TODAY)).toBe(20 * 100 + 11 * 200);
  });

  it("recomputes from a moved start date", () => {
    const changed = win([
      { effectiveFrom: null, amount: 100 },
      { effectiveFrom: "2026-11-21", amount: 200 },
    ]);
    expect(winTotal(changed, "2026-11-15", NONE, TODAY)).toBe(6 * 100 + 11 * 200);
  });

  it("uses the newest rate when the start date moves past an older change", () => {
    const changed = win([
      { effectiveFrom: null, amount: 100 },
      { effectiveFrom: "2026-11-10", amount: 200 },
    ]);
    expect(winTotal(changed, "2026-11-25", NONE, TODAY)).toBe(7 * 200);
  });

  it("takes a slip off at the rate of that day", () => {
    const changed = win([
      { effectiveFrom: null, amount: 100 },
      { effectiveFrom: "2026-11-21", amount: 200 },
    ]);
    expect(winTotal(changed, START, new Set(["2026-11-05", "2026-11-25"]), TODAY)).toBe(19 * 100 + 10 * 200);
  });
});

describe("cleanDaysToEmit", () => {
  it("starts from the day the behaviour was added, through yesterday", () => {
    expect(cleanDaysToEmit(behaviour(), NONE, TODAY)).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"]);
  });

  it("continues after the last emitted day", () => {
    expect(cleanDaysToEmit(behaviour({ cleanEmittedThrough: "2026-11-29" }), NONE, TODAY)).toEqual(["2026-11-30"]);
  });

  it("leaves out slip days", () => {
    const b = behaviour({ cleanEmittedThrough: "2026-11-29" });
    expect(cleanDaysToEmit(b, new Set(["2026-11-30"]), TODAY)).toEqual([]);
  });

  it("starts no earlier than the start date", () => {
    const b = behaviour({ createdOn: "2026-11-20", startedOn: "2026-11-29" });
    expect(cleanDaysToEmit(b, NONE, TODAY)).toEqual(["2026-11-29", "2026-11-30"]);
  });

  it("has nothing on the day the behaviour is added", () => {
    expect(cleanDaysToEmit(behaviour({ createdOn: TODAY }), NONE, TODAY)).toEqual([]);
  });
});
