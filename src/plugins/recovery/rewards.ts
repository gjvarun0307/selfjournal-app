import { dayKey, shiftDay, type DayKey } from "@/core/days/days";
import type { PluginContext } from "@/core/plugins/types";
import { xpRule, type RewardsContribution } from "@/core/rewards/types";

import { dayCount } from "./wins";

/** Measures over Recovery's own tables. `today` is injectable for tests. */
export async function measureRecovery(ctx: PluginContext, today: DayKey): Promise<Record<string, number>> {
  const rows = await ctx.db.all<{ id: string; started_on: string; archived_at: number | null }>(
    "SELECT id, started_on, archived_at FROM recovery_behaviours",
  );
  const active = rows.filter((r) => r.archived_at == null);
  const activeIds = new Set(active.map((r) => r.id));
  const daysInRecovery = Math.max(
    0,
    ...active.filter((r) => r.started_on <= today).map((r) => dayCount(r.started_on, today)),
  );

  const slips = (await ctx.db.all<{ behaviour_id: string; day: string }>(
    "SELECT behaviour_id, day FROM recovery_slips",
  )).filter((s) => activeIds.has(s.behaviour_id));
  const slipKeys = new Set(slips.map((s) => `${s.behaviour_id}:${s.day}`));
  const yesterday = shiftDay(today, -1);
  const keptGoing = slips.filter((s) => {
    const next = shiftDay(s.day, 1);
    return next <= yesterday && !slipKeys.has(`${s.behaviour_id}:${next}`);
  }).length;

  return { behaviours: rows.length, daysInRecovery, keptGoing };
}

export const recoveryRewards: RewardsContribution = {
  xp: [
    xpRule({
      id: "recovery.clean",
      event: "recovery.cleanDay",
      xp: 10,
      key: (p) => `${p.behaviourId}:${p.day}`,
      day: (p) => p.day,
    }),
    xpRule({
      id: "recovery.milestone",
      event: "recovery.milestone",
      xp: 50,
      key: (p) => `${p.behaviourId}:${p.days}`,
    }),
  ],
  recheckOn: ["recovery.created", "recovery.slip", "recovery.slipRemoved"],
  measure: (ctx) => measureRecovery(ctx, dayKey(new Date())),
  achievements: [
    { id: "recovery.first-step", title: "First step", description: "Add something you're stepping away from.", icon: "👣", tier: "bronze", measure: "behaviours", target: 1 },
    { id: "recovery.one-week", title: "One week", description: "Reach a week in recovery.", icon: "🌤️", tier: "bronze", measure: "daysInRecovery", target: 7 },
    { id: "recovery.thirty-days", title: "Thirty days", description: "Reach thirty days in recovery.", icon: "🌿", tier: "silver", measure: "daysInRecovery", target: 30 },
    { id: "recovery.ninety-days", title: "Ninety days", description: "Reach ninety days in recovery.", icon: "🌳", tier: "gold", measure: "daysInRecovery", target: 90 },
    { id: "recovery.one-year", title: "One year", description: "Reach a year in recovery.", icon: "🌅", tier: "gold", measure: "daysInRecovery", target: 365 },
    { id: "recovery.kept-going", title: "Kept going", description: "A slip didn't stop you.", icon: "🤝", tier: "silver", hidden: true, measure: "keptGoing", target: 1 },
  ],
  platinum: { title: "Long road", description: "Collect every Recovery trophy.", icon: "🛤️" },
};
