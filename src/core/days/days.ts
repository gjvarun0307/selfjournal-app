/** A local calendar day, "YYYY-MM-DD". */
export type DayKey = string;

const pad = (n: number) => String(n).padStart(2, "0");

export function dayKey(d: Date): DayKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** True for a real calendar day written "YYYY-MM-DD" (not "2026-02-30"). */
export function isDayKey(value: string): value is DayKey {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = parse(value);
  return dayKey(new Date(y, m - 1, d)) === value;
}

function parse(day: DayKey): [number, number, number] {
  const [y, m, d] = day.split("-").map(Number);
  return [y, m, d];
}

/** Calendar arithmetic, so a DST change never skips or repeats a day. */
export function shiftDay(day: DayKey, n: number): DayKey {
  const [y, m, d] = parse(day);
  return dayKey(new Date(y, m - 1, d + n));
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function weekday(day: DayKey): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const [y, m, d] = parse(day);
  const w = new Date(y, m - 1, d).getDay();
  return (w === 0 ? 7 : w) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

/** That week's Monday. */
export function weekStart(day: DayKey): DayKey {
  return shiftDay(day, 1 - weekday(day));
}

/** b minus a, in calendar days (DST-safe: compares UTC midnights of the calendar fields). */
export function daysBetween(a: DayKey, b: DayKey): number {
  const [ay, am, ad] = parse(a);
  const [by, bm, bd] = parse(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Adds calendar months, clamping to the target month's last day. */
export function addMonths(day: DayKey, n: number): DayKey {
  const [y, m, d] = parse(day);
  const lastDay = new Date(y, m - 1 + n + 1, 0).getDate();
  return dayKey(new Date(y, m - 1 + n, Math.min(d, lastDay)));
}

export function dayLabel(day: DayKey, today: DayKey): string {
  if (day === today) return "Today";
  if (day === shiftDay(today, -1)) return "Yesterday";
  const [y, m, d] = parse(day);
  const sameYear = y === parse(today)[0];
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" as const }),
  });
}
