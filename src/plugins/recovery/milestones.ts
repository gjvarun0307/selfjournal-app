import { addMonths, daysBetween, shiftDay, type DayKey } from "@/core/days/days";

import type { Behaviour } from "./types";
import { dayCount } from "./wins";

export interface Milestone {
  /** "7d", "30d", "90d", "6m", then "1y", "2y", … */
  key: string;
  /** The day it falls on. */
  day: DayKey;
  /** The inclusive day count on that day. */
  days: number;
}

/**
 * The milestones before the yearly ones (design §9). 7, 30 and 90 days are the days the inclusive count reads
 * 7, 30 and 90; six months is a calendar anniversary of the start date. After these, one every year (`<n>y`).
 */
export const MILESTONES: readonly { key: string; dayFrom: (startedOn: DayKey) => DayKey }[] = [
  { key: "7d", dayFrom: (s) => shiftDay(s, 6) },
  { key: "30d", dayFrom: (s) => shiftDay(s, 29) },
  { key: "90d", dayFrom: (s) => shiftDay(s, 89) },
  { key: "6m", dayFrom: (s) => addMonths(s, 6) },
];

/** Every milestone on or before today, ascending. Slips never affect them. */
export function reachedMilestones(startedOn: DayKey, today: DayKey): Milestone[] {
  const out: Milestone[] = [];
  const add = (key: string, day: DayKey) => out.push({ key, day, days: dayCount(startedOn, day) });
  for (const m of MILESTONES) {
    const day = m.dayFrom(startedOn);
    if (day <= today) add(m.key, day);
  }
  for (let years = 1; ; years++) {
    const day = addMonths(startedOn, 12 * years);
    if (day > today) break;
    add(`${years}y`, day);
  }
  return out;
}

/**
 * The milestone to show a sheet for today, if any: the latest one that fell on or after the day the behaviour
 * was added, at most 7 days ago, and not shown yet.
 */
export function dueMilestoneSheet(b: Behaviour, today: DayKey, shown: ReadonlySet<string>): Milestone | null {
  const due = reachedMilestones(b.startedOn, today).filter(
    (m) => m.day >= b.createdOn && daysBetween(m.day, today) <= 7 && !shown.has(m.key),
  );
  return due.at(-1) ?? null;
}
