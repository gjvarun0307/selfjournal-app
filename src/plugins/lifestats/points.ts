import { daysBetween, type DayKey } from '@/core/days/days';

import { DAILY_CAP, KEEP, RANK_THRESHOLDS, WINDOW_DAYS } from './numbers';

/** Points of one stat today: each day's gains capped, then decayed by age. */
export function statPoints(gains: { day: DayKey; points: number }[], today: DayKey): number {
  const perDay = new Map<DayKey, number>();
  for (const g of gains) perDay.set(g.day, (perDay.get(g.day) ?? 0) + g.points);
  let total = 0;
  for (const [day, sum] of perDay) {
    const age = Math.max(0, daysBetween(day, today));
    if (age > WINDOW_DAYS) continue;
    total += Math.min(sum, DAILY_CAP) * KEEP ** age;
  }
  return total;
}

export function rankOf(points: number): { rank: 1 | 2 | 3 | 4 | 5; progress: number } {
  let i = 0;
  while (i < RANK_THRESHOLDS.length - 1 && points >= RANK_THRESHOLDS[i + 1]) i++;
  const rank = (i + 1) as 1 | 2 | 3 | 4 | 5;
  if (rank === 5) return { rank, progress: 1 };
  const from = RANK_THRESHOLDS[i];
  const to = RANK_THRESHOLDS[i + 1];
  return { rank, progress: (Math.max(points, 0) - from) / (to - from) };
}
