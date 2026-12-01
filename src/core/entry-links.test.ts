import { newEntryHref, parseNewEntryParams, type NewEntryParams } from "./entry-links";

describe("entry links params contract", () => {
  it("newEntryHref round-trips through parseNewEntryParams, emoji and quotes included", () => {
    const input: NewEntryParams = {
      typeId: "habits.win",
      day: "2026-11-13",
      prefill: { habit: 'The "big" one 🎹', note: "a, b & c" },
      link: { pluginId: "habits", refId: "h1", label: 'Piano "keys"', emoji: "🎹" },
      prompt: "How did piano go today?",
      returnTo: "/habits",
    };
    const href = newEntryHref(input);
    expect(href.pathname).toBe("/journal/edit");
    for (const v of Object.values(href.params)) expect(typeof v).toBe("string");
    expect(parseNewEntryParams(href.params)).toEqual(input);
  });

  it("leaves out params that weren't given", () => {
    const href = newEntryHref({ typeId: "journal.day", day: "2026-11-13" });
    expect(href.params).toEqual({ typeId: "journal.day", day: "2026-11-13" });
    expect(parseNewEntryParams(href.params)).toEqual({ typeId: "journal.day", day: "2026-11-13" });
  });

  it("drops a malformed link but keeps the rest", () => {
    expect(parseNewEntryParams({ typeId: "x", day: "2026-11-13", link: "{bad" })).toEqual({
      typeId: "x",
      day: "2026-11-13",
    });
  });

  it("drops a link missing a field, and prefill that isn't an object of strings", () => {
    const link = JSON.stringify({ pluginId: "habits", refId: "h1", label: "Piano" });
    expect(parseNewEntryParams({ typeId: "x", day: "2026-11-13", link, prefill: "[1,2]" })).toEqual({
      typeId: "x",
      day: "2026-11-13",
    });
    expect(parseNewEntryParams({ typeId: "x", day: "2026-11-13", prefill: '{"a":1}' })).toEqual({
      typeId: "x",
      day: "2026-11-13",
    });
  });

  it("returns null without typeId or day", () => {
    expect(parseNewEntryParams({ typeId: "x" })).toBeNull();
    expect(parseNewEntryParams({ day: "2026-11-13" })).toBeNull();
    expect(parseNewEntryParams({ typeId: "", day: "2026-11-13" })).toBeNull();
  });

  it("takes the first value of a repeated param", () => {
    expect(parseNewEntryParams({ typeId: ["a", "b"], day: ["2026-11-13"] })).toEqual({ typeId: "a", day: "2026-11-13" });
  });
});
