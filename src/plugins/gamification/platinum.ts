import { shiftDay, type DayKey } from "@/core/days/days";
import type { AchievementDef } from "@/core/rewards/types";

/** True when there is at least one non-hidden achievement and all of them are unlocked. */
export function platinumDue(defs: AchievementDef[], unlocked: ReadonlySet<string>): boolean {
  const visible = defs.filter((d) => !d.hidden);
  return visible.length > 0 && visible.every((d) => unlocked.has(d.id));
}

/** Rule window: true when no window is set or day >= today - (pastDays - 1). */
export function inWindow(day: DayKey, today: DayKey, pastDays?: number): boolean {
  return pastDays === undefined || day >= shiftDay(today, -(pastDays - 1));
}
