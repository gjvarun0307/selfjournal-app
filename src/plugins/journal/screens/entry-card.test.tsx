import { render, screen } from "@testing-library/react-native";

import type { EntryTypeDefinition } from "@/core/entry-types/types";
import type { JournalEntry } from "../journal-service";
import { EntryCard } from "./entry-card";

const type: EntryTypeDefinition = {
  id: "journal.game",
  name: "Game cleared",
  description: "",
  icon: "game-controller",
  fields: [
    { key: "game", label: "Game", kind: "text" },
    { key: "hours", label: "Hours played", kind: "number", unit: "h" },
  ],
  photos: false,
  titleField: "game",
  card: { variant: "note", tint: "lilac" },
  templateId: "game",
};

const entry = { id: "e1", day: "2026-05-10", typeId: "journal.game", fields: { game: "Hades", hours: 62 }, photoIds: [], links: [] } as unknown as JournalEntry;

describe("EntryCard units", () => {
  it("shows a number with its unit", async () => {
    await render(<EntryCard entry={entry} type={type} onPress={() => {}} />);
    expect(screen.getByText("62 h")).toBeTruthy();
  });

  it("shows a cover card's number with its unit too", async () => {
    await render(<EntryCard entry={entry} type={{ ...type, card: { variant: "cover", tint: "lilac" } }} onPress={() => {}} />);
    expect(screen.getByText("62 h")).toBeTruthy();
  });
});
