import type { Frequency, Habit, Pause } from "./types";
import {
  isPausedOn,
  isPlannedOn,
  mergePauses,
  partOfDay,
  rowMeta,
  todayView,
  usualInterval,
} from "./schedule";

let seq = 0;
function habit(name: string, over: Partial<Habit> = {}): Habit {
  seq += 1;
  return {
    id: name,
    name,
    emoji: "x",
    tint: "sky",
    frequency: { kind: "daily" },
    timeOfDay: "any",
    tinyVersion: null,
    why: null,
    startedOn: "2026-11-01",
    reminderTimes: [],
    archivedAt: null,
    createdAt: seq,
    updatedAt: seq,
    ...over,
  };
}

const base = {
  doneToday: new Set<string>(),
  pausedToday: new Set<string>(),
  weekCounts: new Map<string, number>(),
  today: "2026-11-17",
};
const ids = (hs: Habit[]) => hs.map((h) => h.name);

describe("partOfDay", () => {
  it("splits the day", () => {
    expect(partOfDay(11)).toBe("morning");
    expect(partOfDay(12)).toBe("afternoon");
    expect(partOfDay(16)).toBe("afternoon");
    expect(partOfDay(17)).toBe("evening");
  });
});

describe("todayView", () => {
  const gym = habit("Gym", { timeOfDay: "morning" });
  const water = habit("Water", { timeOfDay: "morning" });
  const piano = habit("Piano", { timeOfDay: "any" });
  const teeth = habit("Teeth", { timeOfDay: "evening" });

  it("sections at 8am", () => {
    const v = todayView({ ...base, habits: [gym, water, piano, teeth], hour: 8 });
    expect(v.sections.map((s) => s.key)).toEqual(["now", "any", "later"]);
    expect(v.sections.map((s) => s.title)).toEqual(["This morning", "Any time", "Later today"]);
    expect(ids(v.sections[0].habits)).toEqual(["Gym", "Water"]);
  });

  it("sections at 9pm with earlier and done", () => {
    const v = todayView({
      ...base,
      habits: [gym, water, piano, teeth],
      doneToday: new Set(["Gym"]),
      hour: 21,
    });
    expect(v.sections.map((s) => s.key)).toEqual(["now", "any", "earlier"]);
    expect(ids(v.sections[0].habits)).toEqual(["Teeth"]);
    expect(ids(v.sections[2].habits)).toEqual(["Water"]);
    expect(v.sections[2].title).toBe("Still open from earlier");
    expect(ids(v.done)).toEqual(["Gym"]);
  });

  it("puts off-day weekdays habits in notPlanned", () => {
    const h = habit("Run", { frequency: { kind: "weekdays", days: [1, 4, 6] } });
    const tue = todayView({ ...base, habits: [h], hour: 8 });
    expect(ids(tue.notPlanned)).toEqual(["Run"]);
    expect(tue.sections).toEqual([]);
    const thu = todayView({ ...base, habits: [h], today: "2026-11-19", hour: 8 });
    expect(thu.notPlanned).toEqual([]);
    expect(ids(thu.sections[0].habits)).toEqual(["Run"]);
  });

  it("keeps weekly habits planned after the goal", () => {
    const h = habit("Swim", { frequency: { kind: "weekly", target: 4 } });
    const weekCounts = new Map([["Swim", 4]]);
    const v = todayView({ ...base, habits: [h], weekCounts, hour: 8 });
    expect(ids(v.sections[0].habits)).toEqual(["Swim"]);
    expect(rowMeta(h, 4)).toBe("4 × a week");
    expect(rowMeta(h, 2)).toBe("2 of 4 this week");
  });

  it("a habit paused today but done today goes to done", () => {
    const p = habit("Paused");
    const v = todayView({
      ...base,
      habits: [p],
      pausedToday: new Set(["Paused"]),
      doneToday: new Set(["Paused"]),
      hour: 8,
    });
    expect(ids(v.done)).toEqual(["Paused"]);
    expect(v.sections).toEqual([]);
  });

  it("hides paused and archived habits", () => {
    const p = habit("Paused");
    const a = habit("Archived", { archivedAt: 5 });
    const v = todayView({ ...base, habits: [p, a], pausedToday: new Set(["Paused"]), hour: 8 });
    expect(v.sections).toEqual([]);
    expect(v.done).toEqual([]);
    expect(v.notPlanned).toEqual([]);
  });
});

describe("rowMeta", () => {
  it("describes daily and weekdays", () => {
    expect(rowMeta(habit("a"), 0)).toBe("Every day");
    const f: Frequency = { kind: "weekdays", days: [1, 4, 6] };
    expect(rowMeta(habit("b", { frequency: f }), 0)).toBe("Mon · Thu · Sat");
  });
});

describe("isPlannedOn", () => {
  it("daily and weekly always", () => {
    expect(isPlannedOn(habit("a"), "2026-11-17")).toBe(true);
    expect(isPlannedOn(habit("b", { frequency: { kind: "weekly", target: 2 } }), "2026-11-17")).toBe(true);
  });
});

describe("pauses", () => {
  const p = (from: string, until: string | null, id = from): Pause => ({ id, habitId: "h", from, until });

  it("merges overlapping or touching ranges", () => {
    const m = mergePauses([p("2026-11-03", "2026-11-05"), p("2026-11-05", "2026-11-07")]);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ from: "2026-11-03", until: "2026-11-07" });
  });

  it("merges adjacent days", () => {
    const m = mergePauses([p("2026-11-03", "2026-11-04"), p("2026-11-05", "2026-11-07")]);
    expect(m).toHaveLength(1);
    expect(m[0].until).toBe("2026-11-07");
  });

  it("an open end absorbs later ranges", () => {
    const m = mergePauses([p("2026-11-10", "2026-11-12"), p("2026-11-01", null)]);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ from: "2026-11-01", until: null });
  });

  it("keeps separate ranges apart", () => {
    expect(mergePauses([p("2026-11-01", "2026-11-02"), p("2026-11-05", "2026-11-06")])).toHaveLength(2);
  });

  it("isPausedOn includes both ends", () => {
    const ps = [p("2026-11-03", "2026-11-05")];
    expect(isPausedOn(ps, "2026-11-03")).toBe(true);
    expect(isPausedOn(ps, "2026-11-05")).toBe(true);
    expect(isPausedOn(ps, "2026-11-06")).toBe(false);
    expect(isPausedOn([p("2026-11-03", null)], "2027-01-01")).toBe(true);
  });
});

describe("usualInterval", () => {
  it("computes days between", () => {
    expect(usualInterval({ kind: "daily" })).toBe(1);
    expect(usualInterval({ kind: "weekly", target: 1 })).toBe(7);
    expect(usualInterval({ kind: "weekdays", days: [1, 4] })).toBe(3.5);
  });
});
