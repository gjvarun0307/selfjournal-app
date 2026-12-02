import { daysBetween, shiftDay, type DayKey } from "@/core/days/days";

import type { Behaviour, Win } from "./types";

/** "In recovery since" counted inclusively: the start date itself is day 1. A slip never lowers it. */
export function dayCount(startedOn: DayKey, today: DayKey): number {
  return daysBetween(startedOn, today) + 1;
}

const earlier = (a: DayKey, b: DayKey) => (a < b ? a : b);
const later = (a: DayKey, b: DayKey) => (a > b ? a : b);

function slipsBetween(slips: ReadonlySet<DayKey>, from: DayKey, to: DayKey): number {
  let n = 0;
  for (const day of slips) if (day >= from && day <= to) n++;
  return n;
}

/**
 * A win's running total (design §5), computed on read. Each rate applies from its day (the start date for
 * the first, never earlier than it) until the day before the next rate, or through today. Every day without
 * a slip adds that rate; a weekly amount adds a seventh per day.
 */
export function winTotal(win: Win, startedOn: DayKey, slips: ReadonlySet<DayKey>, today: DayKey): number {
  // Order by the recorded day (the first rate, null, before any change), then clamp to the start date, so
  // after the start date moves later the newest rate that began on or before it is the one that applies.
  const segments = [...win.rates]
    .sort((a, b) => {
      const x = a.effectiveFrom ?? "";
      const y = b.effectiveFrom ?? "";
      return x < y ? -1 : x > y ? 1 : 0;
    })
    .map((r) => ({ from: later(r.effectiveFrom ?? startedOn, startedOn), amount: r.amount }));
  let sum = 0;
  segments.forEach((seg, i) => {
    const next = segments[i + 1];
    const to = next ? earlier(shiftDay(next.from, -1), today) : today;
    if (to < seg.from) return;
    sum += seg.amount * (daysBetween(seg.from, to) + 1 - slipsBetween(slips, seg.from, to));
  });
  return win.per === "week" ? sum / 7 : sum;
}

/**
 * The days a clean-day event is still owed for: from when the behaviour was added (never before its start
 * date, and after the last day already processed) through yesterday, leaving out slips. Ascending.
 */
export function cleanDaysToEmit(b: Behaviour, slips: ReadonlySet<DayKey>, today: DayKey): DayKey[] {
  const candidates = [b.createdOn, b.startedOn];
  if (b.cleanEmittedThrough !== null) candidates.push(shiftDay(b.cleanEmittedThrough, 1));
  const yesterday = shiftDay(today, -1);
  const out: DayKey[] = [];
  for (let day = candidates.reduce(later); day <= yesterday; day = shiftDay(day, 1)) {
    if (!slips.has(day)) out.push(day);
  }
  return out;
}
