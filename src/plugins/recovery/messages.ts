import { pickIndex } from "@/core/messages/pick";
import type { AppSettings } from "@/core/settings/app-settings";

// Copy rules (design §9): calm, warm and varied. No exclamation marks, no guilt, never "missed", "streak",
// "start again" or "you slipped". A slip takes nothing away from the since date or the days, so the lines
// after one say what is still true rather than what went wrong. No line names the behaviour.

export type Pool = "slip" | "milestone";

export interface LineVars {
  /** The since date as shown, e.g. "Oct 19". */
  since: string;
  /** The milestone's label (`milestoneLabel`), for the milestone pool. */
  label?: string;
}
type Filled = { since: string; label: string };
export type Line = (v: Filled) => string;

export const POOLS: Record<Pool, Line[]> = {
  slip: [
    () => "Thanks for being honest with yourself. Your wins are still here.",
    () => "One day doesn't undo the others.",
    (v) => `Still in recovery since ${v.since}.`,
    () => "It's noted. Be gentle with yourself today.",
    () => "Everything you've built is still yours.",
    (v) => `Your days still count from ${v.since}.`,
    () => "Recovery isn't a straight line. You're still on your way.",
    () => "It takes courage to write that down. Thank you.",
  ],
  milestone: [
    (v) => `${v.label} since ${v.since}. That's yours.`,
    (v) => `${v.label} in recovery. That counts for a lot.`,
    (v) => `${v.label} since ${v.since}. Take a quiet moment with that.`,
    (v) => `${v.label}. You've come a long way since ${v.since}.`,
    (v) => `${v.label} of choosing this, one day at a time.`,
  ],
};

const FIXED_LABELS: Record<string, string> = {
  "7d": "One week",
  "30d": "30 days",
  "90d": "90 days",
  "6m": "Six months",
  "1y": "One year",
};

/** "7d" -> "One week", "6m" -> "Six months", "1y" -> "One year", "2y" -> "2 years". */
export function milestoneLabel(key: string): string {
  const fixed = FIXED_LABELS[key];
  if (fixed) return fixed;
  const years = /^(\d+)y$/.exec(key);
  if (!years) throw new Error(`Unknown milestone key: ${key}`);
  return `${Number(years[1])} years`;
}

/** A random line from `pool`, never the one shown last from it. Remembers it in `msg.last.<pool>`. */
export async function nextLine(
  pool: Pool,
  vars: LineVars,
  settings: AppSettings,
  random: () => number = Math.random,
): Promise<string> {
  if (pool === "milestone" && !vars.label) throw new Error("A milestone line needs a label");
  const key = `msg.last.${pool}`;
  const stored = await settings.get(key);
  const last = stored !== null && /^\d+$/.test(stored) ? Number(stored) : null;
  const lines = POOLS[pool];
  const index = pickIndex(lines.length, last, random);
  await settings.set(key, String(index));
  return lines[index]({ since: vars.since, label: vars.label ?? "" });
}
