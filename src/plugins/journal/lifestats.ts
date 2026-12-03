import { statAction, type LifeStatsContribution } from "@/core/lifestats/types";

export const journalLifeStats: LifeStatsContribution = {
  actions: [
    statAction({
      id: "journal.entry",
      event: "journal.entryCreated",
      points: 5,
      target: () => "entry",
      key: (p) => p.entryId,
      day: (p) => p.day,
    }),
  ],
  async targets() {
    return [{ actionId: "journal.entry", id: "entry", label: "Write a journal entry", emoji: "📓", hint: "heart" }];
  },
};
