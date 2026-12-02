import { weekStart } from "@/core/days/days";
import type { PluginContext } from "@/core/plugins/types";
import { xpRule, type RewardsContribution } from "@/core/rewards/types";

async function measure(ctx: PluginContext): Promise<Record<string, number>> {
  const entries = await ctx.db.first<{ n: number }>("SELECT COUNT(*) AS n FROM journal_entries");
  const withPhoto = await ctx.db.first<{ n: number }>(
    "SELECT COUNT(DISTINCT entry_id) AS n FROM journal_entry_photos",
  );
  const days = await ctx.db.all<{ day: string }>("SELECT DISTINCT day FROM journal_entries");
  const perWeek = new Map<string, number>();
  for (const { day } of days) {
    const w = weekStart(day);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
  }
  const times = await ctx.db.all<{ created_at: number }>("SELECT created_at FROM journal_entries");
  const nightEntries = times.filter((t) => new Date(t.created_at).getHours() < 4).length;
  return {
    entries: entries?.n ?? 0,
    daysWithEntry: days.length,
    entriesWithPhoto: withPhoto?.n ?? 0,
    bestWeekDays: Math.max(0, ...perWeek.values()),
    nightEntries,
  };
}

export const journalRewards: RewardsContribution = {
  xp: [
    xpRule({
      id: "journal.entry",
      event: "journal.entryCreated",
      xp: 10,
      key: (p) => p.entryId,
      day: (p) => p.day,
      dailyCap: 3,
      pastDays: 7,
    }),
  ],
  recheckOn: ["journal.entryUpdated"],
  measure,
  achievements: [
    { id: "journal.first-page", title: "First page", description: "Write your first entry.", icon: "✍️", tier: "bronze", measure: "entries", target: 1 },
    { id: "journal.ten-pages", title: "Ten pages", description: "Write ten entries.", icon: "📚", tier: "bronze", measure: "entries", target: 10 },
    { id: "journal.picture-this", title: "Picture this", description: "Add a photo to an entry.", icon: "📷", tier: "bronze", measure: "entriesWithPhoto", target: 1 },
    { id: "journal.week-of-pages", title: "A week of pages", description: "Write on all seven days of one week.", icon: "🗓️", tier: "silver", measure: "bestWeekDays", target: 7 },
    { id: "journal.fifty-days", title: "Fifty days", description: "Write on fifty different days.", icon: "🌱", tier: "silver", measure: "daysWithEntry", target: 50 },
    { id: "journal.hundred-days", title: "A hundred days", description: "Write on a hundred different days.", icon: "🏛️", tier: "gold", measure: "daysWithEntry", target: 100 },
    { id: "journal.night-owl", title: "Night owl", description: "Write an entry between midnight and 4 am.", icon: "🦉", tier: "bronze", hidden: true, measure: "nightEntries", target: 1 },
  ],
  platinum: { title: "Bookbinder", description: "Collect every Journal trophy.", icon: "📖" },
};
