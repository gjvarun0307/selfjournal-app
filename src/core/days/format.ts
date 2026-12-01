import type { DayKey } from "./days";

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "Nov 3", with the year when it isn't `today`'s. */
export function shortDate(day: DayKey, today: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  const text = `${MONTH_NAMES[m - 1].slice(0, 3)} ${d}`;
  return y === Number(today.slice(0, 4)) ? text : `${text}, ${y}`;
}
