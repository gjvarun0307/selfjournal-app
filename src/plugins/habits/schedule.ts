import { shiftDay, weekday, type DayKey } from "@/core/days/days";
import type { Frequency, Habit, Pause } from "./types";

type Part = "morning" | "afternoon" | "evening";

export function partOfDay(hour: number): Part {
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

export function isPlannedOn(h: Habit, day: DayKey): boolean {
  if (h.frequency.kind === "weekdays") return h.frequency.days.includes(weekday(day));
  return true;
}

export function isPausedOn(pauses: Pause[], day: DayKey): boolean {
  return pauses.some((p) => p.from <= day && (p.until === null || day <= p.until));
}

/** Merges overlapping or touching ranges; an open end absorbs everything after it. */
export function mergePauses(pauses: Pause[]): Pause[] {
  const sorted = [...pauses].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const out: Pause[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (last && (last.until === null || p.from <= shiftDay(last.until, 1))) {
      if (last.until !== null && (p.until === null || p.until > last.until)) {
        last.until = p.until;
      }
    } else {
      out.push({ ...p });
    }
  }
  return out;
}

export function usualInterval(f: Frequency): number {
  if (f.kind === "weekly") return 7 / f.target;
  if (f.kind === "weekdays") return 7 / f.days.length;
  return 1;
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function rowMeta(h: Habit, weekCount: number): string {
  const f = h.frequency;
  if (f.kind === "weekly") {
    return weekCount < f.target ? `${weekCount} of ${f.target} this week` : `${f.target} × a week`;
  }
  if (f.kind === "weekdays") {
    return [...f.days].sort((a, b) => a - b).map((d) => DAY_NAMES[d - 1]).join(" · ");
  }
  return "Every day";
}

export interface TodaySection {
  key: "now" | "any" | "earlier" | "later";
  title: string;
  habits: Habit[];
}
export interface TodayView {
  sections: TodaySection[];
  done: Habit[];
  notPlanned: Habit[];
}

const ORDER: Part[] = ["morning", "afternoon", "evening"];
const NOW_TITLE: Record<Part, string> = {
  morning: "This morning",
  afternoon: "This afternoon",
  evening: "This evening",
};

export function todayView(input: {
  habits: Habit[];
  doneToday: Set<string>;
  pausedToday: Set<string>;
  weekCounts: Map<string, number>;
  today: DayKey;
  hour: number;
}): TodayView {
  const part = partOfDay(input.hour);
  const nowIdx = ORDER.indexOf(part);
  const buckets: Record<TodaySection["key"], Habit[]> = { now: [], any: [], earlier: [], later: [] };
  const done: Habit[] = [];
  const notPlanned: Habit[] = [];

  const habits = input.habits
    .filter((h) => h.archivedAt === null)
    .sort((a, b) => a.createdAt - b.createdAt);

  for (const h of habits) {
    if (input.doneToday.has(h.id)) done.push(h);
    else if (input.pausedToday.has(h.id)) continue;
    else if (!isPlannedOn(h, input.today)) notPlanned.push(h);
    else if (h.timeOfDay === "any") buckets.any.push(h);
    else {
      const i = ORDER.indexOf(h.timeOfDay);
      buckets[i === nowIdx ? "now" : i < nowIdx ? "earlier" : "later"].push(h);
    }
  }

  const titles = { now: NOW_TITLE[part], any: "Any time", earlier: "Still open from earlier", later: "Later today" };
  const sections = (["now", "any", "earlier", "later"] as const)
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, title: titles[key], habits: buckets[key] }));
  return { sections, done, notPlanned };
}
