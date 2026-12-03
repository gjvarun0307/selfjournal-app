import { statAction, type LifeStatsContribution } from "@/core/lifestats/types";

export const recoveryLifeStats: LifeStatsContribution = {
  actions: [
    statAction({
      id: "recovery.cleanDay",
      event: "recovery.cleanDay",
      points: 10,
      target: (p) => p.behaviourId,
      key: (p) => `${p.behaviourId}:${p.day}`,
      day: (p) => p.day,
    }),
  ],
  async targets(ctx) {
    const rows = await ctx.db.all<{ id: string; name: string; emoji: string; archived_at: number | null }>(
      "SELECT id, name, emoji, archived_at FROM recovery_behaviours ORDER BY position, rowid",
    );
    return rows.map((r) => ({
      actionId: "recovery.cleanDay",
      id: r.id,
      label: r.name,
      emoji: r.emoji,
      hint: "discipline" as const,
      archived: r.archived_at != null,
    }));
  },
  suggestOn: ["recovery.created"],
};
