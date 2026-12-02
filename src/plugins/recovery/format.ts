import type { Win, WinKind } from "./types";

/** 4300 -> "4,300". */
function grouped(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Whole minutes rolled up: "3 days 14 hours", "5 hours 20 minutes", "45 minutes", "0 minutes". */
function duration(totalMinutes: number): string {
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts = [
    days > 0 ? plural(days, "day") : "",
    hours > 0 ? plural(hours, "hour") : "",
    minutes > 0 ? plural(minutes, "minute") : "",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : plural(0, "minute");
}

const words = (...parts: string[]) =>
  parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" ");

/** A win's running total as shown (design §5). Rounding happens only here. */
export function formatWin(kind: WinKind, total: number, unit: string, object: string): string {
  switch (kind) {
    case "money":
      return words(`${unit.trim()}${grouped(Math.round(total))}`, object);
    case "time":
      return words(duration(Math.round(unit === "minutes" ? total : total * 60)), object);
    case "count":
      return words(String(Math.floor(total)), unit, object);
  }
}

/** True when `formatWin` would show this total as a zero. */
function showsZero(kind: WinKind, total: number, unit: string): boolean {
  switch (kind) {
    case "money":
      return Math.round(total) === 0;
    case "time":
      return Math.round(unit === "minutes" ? total : total * 60) === 0;
    case "count":
      return Math.floor(total) === 0;
  }
}

/**
 * A win on the card and page: its running total, or, while that would show as a zero, what it adds each
 * day or week at its newest amount ("Each day: ₹120 saved"). Never a "0" (design §1).
 */
export function winLine(w: Pick<Win, "kind" | "unit" | "object" | "per" | "rates">, total: number): string {
  if (!showsZero(w.kind, total, w.unit)) return formatWin(w.kind, total, w.unit, w.object);
  return `Each ${w.per}: ${formatWin(w.kind, w.rates.at(-1)?.amount ?? 0, w.unit, w.object)}`;
}

/** "1 day", "44 days". */
export function formatDayCount(n: number): string {
  return plural(n, "day");
}
