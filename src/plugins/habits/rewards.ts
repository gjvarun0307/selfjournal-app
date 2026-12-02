import { dayKey, shiftDay, weekStart } from "@/core/days/days";
import type { PluginContext } from "@/core/plugins/types";
import { xpRule, type RewardsContribution } from "@/core/rewards/types";

async function measure(ctx: PluginContext): Promise<Record<string, number>> {
  const habits = await ctx.db.first<{ n: number }>("SELECT COUNT(*) AS n FROM habits");
  const checks = await ctx.db.all<{ day: string; created_at: number }>(
    "SELECT day, created_at FROM habit_checks",
  );
  return {
    habits: habits?.n ?? 0,
    ticks: checks.length,
    daysWithTick: new Set(checks.map((c) => c.day)).size,
    lateTicks: checks.filter((c) => dayKey(new Date(c.created_at)) > c.day).length,
  };
}

export const habitsRewards: RewardsContribution = {
  xp: [
    xpRule({
      id: "habits.done",
      event: "habit.completed",
      xp: 10,
      key: (p) => `${p.habitId}:${p.day}`,
      day: (p) => p.day,
      pastDays: 7,
    }),
    xpRule({
      id: "habits.week",
      event: "habit.weeklyGoalReached",
      xp: 20,
      key: (p) => `${p.habitId}:${p.weekStart}`,
      day: (p) => shiftDay(p.weekStart, 6),
      pastDays: 7,
    }),
  ],
  recheckOn: ["habit.created"],
  measure,
  achievements: [
    { id: "habits.something-to-grow", title: "Something to grow", description: "Add your first habit.", icon: "🌱", tier: "bronze", measure: "habits", target: 1 },
    { id: "habits.first-tick", title: "First tick", description: "Tick a habit for the first time.", icon: "✅", tier: "bronze", measure: "ticks", target: 1 },
    { id: "habits.late", title: "Better late than never", description: "Tick a habit for an earlier day.", icon: "⏪", tier: "bronze", hidden: true, measure: "lateTicks", target: 1 },
    { id: "habits.fifty-ticks", title: "Fifty ticks", description: "Tick habits fifty times in all.", icon: "🔁", tier: "silver", measure: "ticks", target: 50 },
    { id: "habits.thirty-days", title: "Thirty days", description: "Tick a habit on thirty different days.", icon: "📅", tier: "silver", measure: "daysWithTick", target: 30 },
    { id: "habits.two-fifty", title: "Two hundred fifty ticks", description: "Tick habits two hundred fifty times in all.", icon: "🏔️", tier: "gold", measure: "ticks", target: 250 },
  ],
  platinum: { title: "Gardener", description: "Collect every Habits trophy.", icon: "🌳" },
};
