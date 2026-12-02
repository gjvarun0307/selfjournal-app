import type { Tier } from "@/core/rewards/types";

export const tierXp: Record<Tier, number> = { bronze: 20, silver: 50, gold: 100, platinum: 300 };

/** XP needed to reach `level` (level 1 = 0). */
export function xpForLevel(level: number): number {
  return 25 * level * (level - 1);
}

export function levelFor(xp: number): { level: number; floor: number; next: number } {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  return { level, floor: xpForLevel(level), next: xpForLevel(level + 1) };
}
