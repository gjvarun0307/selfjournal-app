import { journalLifeStats } from "./lifestats";

describe("journalLifeStats", () => {
  it("has one fixed target", async () => {
    expect(await journalLifeStats.targets({} as never)).toEqual([
      { actionId: "journal.entry", id: "entry", label: "Write a journal entry", emoji: "📓", hint: "heart" },
    ]);
  });
});
