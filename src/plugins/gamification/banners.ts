import type { Tier } from "@/core/rewards/types";

export type Celebration =
  | { kind: "unlock"; achievementId: string; title: string; tier: Tier; icon: string }
  | { kind: "level"; level: number };

export type Banner =
  | { kind: "unlock"; text: string; icon: string; achievementId: string }
  | { kind: "many"; text: string; count: number }
  | { kind: "level"; text: string; level: number };

const label = (t: Tier) => t[0].toUpperCase() + t.slice(1);

export function toBanners(waiting: Celebration[]): Banner[] {
  const unlocks = waiting.filter((c): c is Extract<Celebration, { kind: "unlock" }> => c.kind === "unlock");
  const levels = waiting.flatMap((c) => (c.kind === "level" ? [c.level] : []));
  const out: Banner[] = [];
  if (unlocks.length >= 3) {
    out.push({ kind: "many", text: `${unlocks.length} trophies unlocked`, count: unlocks.length });
  } else {
    for (const u of unlocks) {
      out.push({ kind: "unlock", text: `${label(u.tier)} · ${u.title}`, icon: u.icon, achievementId: u.achievementId });
    }
  }
  if (levels.length > 0) {
    const level = Math.max(...levels);
    out.push({ kind: "level", text: `Level ${level}`, level });
  }
  return out;
}
