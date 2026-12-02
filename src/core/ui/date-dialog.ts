import type { DayKey } from "@/core/days/days";

// Helpers for `@expo/ui/jetpack-compose`'s `DatePickerDialog`, shared by the screens that pick days.

/** The Material date dialog works in UTC days: a day goes in, and comes back, as UTC midnight. */
export function utcMidnight(day: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toISOString();
}

export function dayFromDialog(date: Date): DayKey {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** `selectableDates` reads the local calendar day of what it's given; noon stays clear of DST edges. */
export function localNoon(day: DayKey): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}
