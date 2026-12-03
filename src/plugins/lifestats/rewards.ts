import type { PluginContext } from "@/core/plugins/types";
import type { RewardsContribution } from "@/core/rewards/types";

import { getLifeStatsService } from "./lifestats-service";

async function measure(ctx: PluginContext): Promise<Record<string, number>> {
  const ranks = (await getLifeStatsService(ctx).levels()).map((l) => l.rank);
  return { bestRank: Math.max(...ranks), minRank: Math.min(...ranks) };
}

export const lifestatsRewards: RewardsContribution = {
  xp: [],
  recheckOn: ["lifestats.changed"],
  measure,
  achievements: [
    { id: "lifestats.rank-up", title: "Rank up", description: "Reach rank 2 in any stat.", icon: "🌱", tier: "bronze", measure: "bestRank", target: 2 },
    { id: "lifestats.well-rounded", title: "Well rounded", description: "Have every stat at rank 2 or more at once.", icon: "🧭", tier: "silver", measure: "minRank", target: 2 },
    { id: "lifestats.rank-five", title: "Rank five", description: "Reach rank 5 in any stat.", icon: "⭐", tier: "gold", measure: "bestRank", target: 5 },
  ],
  platinum: { title: "All-rounder", description: "Collect every Life stats trophy.", icon: "🌈" },
  // Spec §2: no rank-up banners; ranks show on Me, trophies in the trophy case.
  quiet: true,
};
