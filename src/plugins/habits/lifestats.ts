import { statAction, type LifeStatsContribution, type StatHint } from "@/core/lifestats/types";

const EMOJI: [StatHint, string[]][] = [
  ["body", ["💧", "🚶", "🏃", "🧘", "🍎", "🏋️", "🚴"]],
  ["mind", ["📖", "🧠"]],
  ["craft", ["🎵", "🎨", "✍️"]],
];
const WORDS: [StatHint, string[]][] = [
  ["body", ["walk", "run", "stretch", "water", "gym", "yoga", "sleep"]],
  ["mind", ["read", "learn", "study"]],
  ["craft", ["practise", "practice", "instrument", "draw", "paint", "write", "code"]],
  ["heart", ["call", "friend", "family", "thank"]],
];

const bare = (s: string) => s.replace(/\uFE0F/g, "");

/** The default stat a habit most likely feeds: by emoji, then by whole words in its name. */
export function habitStatHint(name: string, emoji: string): StatHint {
  const e = bare(emoji.trim());
  for (const [hint, list] of EMOJI) if (list.some((x) => bare(x) === e)) return hint;
  const words = new Set(name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  for (const [hint, list] of WORDS) if (list.some((w) => words.has(w))) return hint;
  return "discipline";
}

export const habitsLifeStats: LifeStatsContribution = {
  actions: [
    statAction({
      id: "habits.tick",
      event: "habit.completed",
      points: 10,
      target: (p) => p.habitId,
      key: (p) => `${p.habitId}:${p.day}`,
      day: (p) => p.day,
    }),
  ],
  async targets(ctx) {
    const rows = await ctx.db.all<{ id: string; name: string; emoji: string; archived_at: number | null }>(
      "SELECT id, name, emoji, archived_at FROM habits ORDER BY position, rowid",
    );
    return rows.map((r) => ({
      actionId: "habits.tick",
      id: r.id,
      label: r.name,
      emoji: r.emoji,
      hint: habitStatHint(r.name, r.emoji),
      archived: r.archived_at != null,
    }));
  },
  suggestOn: ["habit.created"],
};
