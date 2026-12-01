import { addMonths, daysBetween, type DayKey } from "@/core/days/days";
import { usualInterval } from "./schedule";
import type { Frequency } from "./types";

/** Total days done (not in a row) that get their own line. */
export const MILESTONES: readonly number[] = [3, 7, 15, 30, 60, 120, 180, 365];

export type Celebration =
  | { kind: "milestone"; days: number }
  | { kind: "anniversary"; key: string }
  | { kind: "first" }
  | { kind: "welcomeBack" }
  | { kind: "encourage" };

/** "1m", "3m", "6m", "9m", "1y", "2y", ... with their month offsets, in date order. */
function* anniversaries(): Generator<[string, number]> {
  for (const m of [1, 3, 6, 9]) yield [`${m}m`, m];
  for (let y = 1; ; y++) yield [`${y}y`, 12 * y];
}

/** The latest anniversary on or before `today`, unless it was already shown. */
export function anniversaryDue(startedOn: DayKey, today: DayKey, shown: string[]): string | null {
  let latest: string | null = null;
  for (const [key, months] of anniversaries()) {
    if (addMonths(startedOn, months) > today) break;
    latest = key;
  }
  return latest !== null && !shown.includes(latest) ? latest : null;
}

export function chooseCelebration(i: {
  totalDays: number;
  startedOn: DayKey;
  today: DayKey;
  previousCheckDay: DayKey | null;
  /** Paused days strictly between the previous check and today. */
  pausedDaysBetween: number;
  frequency: Frequency;
  shownAnniversaries: string[];
}): Celebration {
  if (MILESTONES.includes(i.totalDays)) return { kind: "milestone", days: i.totalDays };
  const key = anniversaryDue(i.startedOn, i.today, i.shownAnniversaries);
  if (key !== null) return { kind: "anniversary", key };
  if (i.previousCheckDay === null) return { kind: "first" };
  const gap = daysBetween(i.previousCheckDay, i.today) - i.pausedDaysBetween;
  if (gap >= Math.max(7, 2 * usualInterval(i.frequency))) return { kind: "welcomeBack" };
  return { kind: "encourage" };
}
