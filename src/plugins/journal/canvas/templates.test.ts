import type { EntryTypeDefinition } from "@/core/entry-types/types";
import type { JournalEntry } from "../journal-service";
import { rotatedBounds } from "./geometry";
import { arrange, linkedSources, type Placed } from "./templates";
import { estimateTextHeight, itemKey } from "./text-size";

const types: Record<string, EntryTypeDefinition> = {
  game: {
    id: "journal.game", name: "Game", description: "", icon: "x", photos: true, titleField: "game",
    card: { variant: "cover", tint: "lilac" }, templateId: "game",
    fields: [
      { key: "game", label: "Game", kind: "text" },
      { key: "hours", label: "Hours", kind: "number" },
      { key: "rating", label: "Rating", kind: "rating" },
      { key: "remember", label: "Remember", kind: "longText" },
    ],
  },
  cooked: {
    id: "journal.cooked", name: "Cooked", description: "", icon: "x", photos: true, titleField: "dish",
    card: { variant: "cover", tint: "peach" }, templateId: "cooked",
    fields: [
      { key: "dish", label: "Dish", kind: "text" },
      { key: "rating", label: "Rating", kind: "rating" },
      { key: "notes", label: "Notes", kind: "longText" },
    ],
  },
  outing: {
    id: "journal.outing", name: "Outing", description: "", icon: "x", photos: true, titleField: "place",
    card: { variant: "cover", tint: "sky" }, templateId: "outing",
    fields: [
      { key: "place", label: "Place", kind: "text" },
      { key: "notes", label: "Notes", kind: "longText" },
    ],
  },
  day: {
    id: "journal.day", name: "Day", description: "", icon: "x", photos: true,
    card: { variant: "note", tint: "sage" }, templateId: "day",
    fields: [{ key: "text", label: "Day", kind: "longText" }],
  },
  feelings: {
    id: "journal.feelings", name: "Feelings", description: "", icon: "x", photos: true,
    card: { variant: "note", tint: "sand" }, templateId: "feelings",
    fields: [{ key: "text", label: "Feelings", kind: "longText" }],
  },
  win: {
    id: "habits.win", name: "Win", description: "", icon: "x", photos: true, titleField: "habit",
    card: { variant: "note", tint: "mint" }, templateId: "win",
    fields: [
      { key: "habit", label: "Habit", kind: "text" },
      { key: "note", label: "Note", kind: "longText" },
    ],
  },
  note: {
    id: "recovery.note", name: "Note", description: "", icon: "x", photos: false, titleField: "about",
    card: { variant: "note", tint: "sand" }, templateId: "note",
    fields: [
      { key: "about", label: "About", kind: "text" },
      { key: "text", label: "Text", kind: "longText" },
    ],
  },
  slip: {
    id: "recovery.slip", name: "Slip", description: "", icon: "x", photos: false,
    card: { variant: "note", tint: "lilac" }, templateId: "slip",
    fields: [
      { key: "happened", label: "Happened", kind: "longText" },
      { key: "feel", label: "Feel", kind: "longText" },
    ],
  },
  other: {
    id: "x.other", name: "Other", description: "", icon: "x", photos: true, titleField: "name",
    card: { variant: "note", tint: "sky" }, templateId: "unknown-template",
    fields: [
      { key: "name", label: "Name", kind: "text" },
      { key: "count", label: "Count", kind: "number" },
      { key: "stars", label: "Stars", kind: "rating" },
      { key: "body", label: "Body", kind: "longText" },
    ],
  },
};

const LONG = "A fairly long note that wraps over several lines so its height matters. ".repeat(3);
const FILLED: Record<string, Record<string, string | number>> = {
  game: { game: "Celeste", hours: 12, rating: 4, remember: LONG },
  cooked: { dish: "Dal", rating: 5, notes: LONG },
  outing: { place: "The lake", notes: LONG },
  day: { text: LONG },
  feelings: { text: LONG },
  win: { habit: "Walk", note: LONG },
  note: { about: "Therapy", text: LONG },
  slip: { happened: LONG, feel: LONG },
  other: { name: "Thing", count: 3, stars: 2, body: LONG },
};
const NOTE_KEY: Record<string, string> = {
  game: "remember", cooked: "notes", outing: "notes", day: "text", feelings: "text",
  win: "note", note: "text", slip: "feel", other: "body",
};

function entryFor(name: string): JournalEntry {
  const photos = name === "note" || name === "slip" ? 0 : 3;
  return {
    id: "e1", day: "2026-05-10", typeId: types[name].id, fields: FILLED[name],
    photoIds: Array.from({ length: photos }, (_, i) => `m${i}`),
    links: name === "win" ? [{ pluginId: "habits", refId: "h1", label: "Walk", emoji: "x" }] : [],
    createdAt: 1, updatedAt: 1,
  };
}

const area = (p: Placed) => p.w * p.h;
function overlapFraction(a: Placed, b: Placed): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.min(area(a), area(b));
}

const FRAME_W = 0.9;
const input = (name: string, extra: Partial<Parameters<typeof arrange>[1]> = {}) => ({
  entry: entryFor(name), type: types[name], frameW: FRAME_W, measured: {}, photoAspect: {}, ...extra,
});

describe.each(Object.keys(types))("template %s", (name) => {
  const templateId = types[name].templateId;
  const run = (extra = {}) => arrange(templateId, input(name, extra));

  it("places exactly one item per linked source", () => {
    const placed = run().items.map((p) => `${p.kind}:${p.source}`).sort();
    const wanted = linkedSources(entryFor(name), types[name]).map((s) => `${s.kind}:${s.source}`).sort();
    expect(placed).toEqual(wanted);
    expect(placed.length).toBeGreaterThan(0);
  });

  it("keeps every rotated item inside the frame", () => {
    const { height, items } = run();
    for (const p of items) {
      const b = rotatedBounds(p);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(FRAME_W);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y + b.h).toBeLessThanOrEqual(height + 1e-9);
    }
  });

  it("does not overlap items beyond 15%", () => {
    const { items } = run();
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        if (templateId === "outing" && items[i].kind === "photo" && items[j].kind === "photo") continue;
        expect(overlapFraction(items[i], items[j])).toBeLessThanOrEqual(0.15);
      }
    }
  });

  it("is deterministic", () => {
    expect(run()).toEqual(run());
  });

  it("uses a measured height in place of the estimate", () => {
    const base = run();
    const key = NOTE_KEY[name];
    const est = base.items.find((p) => p.kind === "field" && p.source === key)!;
    const bigger = est.h + 0.2;
    const measured = { [itemKey("field", key)]: { w: est.w, h: bigger } };
    const after = run({ measured });
    expect(after.items.find((p) => p.source === key && p.kind === "field")!.h).toBe(bigger);
    expect(after.height - base.height).toBeCloseTo(0.2, 2);
  });
});

describe("arrange details", () => {
  it("arranges only a title when nothing else is filled, and is shorter", () => {
    const entry = { ...entryFor("game"), fields: { game: "Celeste" }, photoIds: [] };
    const small = arrange("game", { ...input("game"), entry });
    expect(small.items).toHaveLength(1);
    expect(small.items[0]).toMatchObject({ kind: "field", source: "game", style: { role: "title" } });
    expect(small.height).toBeLessThan(arrange("game", input("game")).height);
    expect(small.height).toBeGreaterThanOrEqual(0.25);
  });

  it("sizes photos from their aspect, defaulting to 4:3", () => {
    const { items } = arrange("day", input("day", { photoAspect: { m0: 2 } }));
    const m0 = items.find((p) => p.source === "m0")!;
    const m1 = items.find((p) => p.source === "m1")!;
    expect(m0.h).toBeCloseTo(m0.w / 2);
    expect(m1.h).toBeCloseTo(m1.w / (4 / 3));
    expect(m0.style).toEqual({ role: "photo", mat: true });
  });

  it("styles notes with the type's tint", () => {
    const note = arrange("game", input("game")).items.find((p) => p.source === "remember")!;
    expect(note.style).toEqual({ role: "note", tint: "lilac" });
  });

  it("note slips are estimated in the hand face", () => {
    const probe = arrange("game", input("game")).items.find((p) => p.source === "remember")!;
    // exactly as many characters as the hand face fits on one line: the app face would need two
    const text = "x".repeat(Math.floor(probe.w / (probe.font! * 0.42)));
    const entry = { ...entryFor("game"), fields: { ...FILLED.game, remember: text } };
    const note = arrange("game", { ...input("game"), entry }).items.find((p) => p.source === "remember")!;
    expect(note.h).toBeCloseTo(estimateTextHeight(text, note.w, note.font!, true, "hand"), 9);
    expect(note.h).toBeLessThan(estimateTextHeight(text, note.w, note.font!, true, "app"));
  });

  it("falls back to raw fields when the type is unknown", () => {
    const entry: JournalEntry = {
      ...entryFor("game"), typeId: "gone.type", fields: { b: "text", a: 5, c: 0, d: "  " }, photoIds: ["m0"],
    };
    const result = arrange("whatever", { entry, type: undefined, frameW: FRAME_W, measured: {}, photoAspect: {} });
    expect(result.items.map((p) => p.source)).toEqual(["b", "a", "m0"]);
    expect(linkedSources(entry, undefined)).toEqual([
      { kind: "field", source: "b" },
      { kind: "field", source: "a" },
      { kind: "photo", source: "m0" },
    ]);
  });

  it("ignores a measured height taken at another width", () => {
    const base = arrange("day", input("day"));
    const est = base.items.find((p) => p.source === "text")!;
    const measured = { [itemKey("field", "text")]: { w: est.w + 0.05, h: est.h + 0.2 } };
    const after = arrange("day", input("day", { measured }));
    expect(after.items.find((p) => p.source === "text")!.h).toBe(est.h);
    expect(after.height).toBe(base.height);
    const links = arrange("win", input("win")).items.find((p) => p.kind === "links")!;
    const wrongLinks = { [itemKey("links", "")]: { w: links.w / 2, h: links.h + 0.2 } };
    expect(arrange("win", input("win", { measured: wrongLinks })).items.find((p) => p.kind === "links")!.h).toBe(links.h);
  });

  it("puts the title first in the fallback layout, then the other fields in order", () => {
    const type: EntryTypeDefinition = {
      ...types.other,
      fields: [
        { key: "body", label: "Body", kind: "longText" },
        { key: "count", label: "Count", kind: "number" },
        { key: "name", label: "Name", kind: "text" },
      ],
    };
    const entry: JournalEntry = { ...entryFor("other"), fields: { body: "Some words", count: 2, name: "Thing" }, photoIds: [] };
    const { items } = arrange("unknown-template", { entry, type, frameW: FRAME_W, measured: {}, photoAspect: {} });
    expect(items.map((p) => p.source)).toEqual(["name", "body", "count"]);
    expect(items[0].y).toBeLessThan(items[1].y);
    expect(items[1].y).toBeLessThan(items[2].y);
  });

  it("skips empty values and legacy keys in linkedSources", () => {
    const entry = { ...entryFor("game"), fields: { game: "G", hours: 0, rating: 0, remember: "", legacy: "x" }, photoIds: [] };
    expect(linkedSources(entry, types.game)).toEqual([{ kind: "field", source: "game" }]);
  });

  describe("variation", () => {
    const withCorners: EntryTypeDefinition = { ...types.game, canvas: { corners: ["A", "B", "C"] } };
    const ids = Array.from({ length: 12 }, (_, i) => `entry-${i}`);
    const run = (id: string, o: { type?: EntryTypeDefinition; templateId?: string; variation?: boolean } = {}) =>
      arrange(o.templateId ?? "game", {
        ...input("game", { type: o.type ?? types.game, variation: o.variation ?? true }),
        entry: { ...entryFor("game"), id },
      });

    it("variation off keeps the fixed cycles", () => {
      const { items } = run("entry-1", { type: withCorners, variation: false });
      expect(items.filter((p) => p.kind === "photo").map((p) => p.rotation)).toEqual([-3, 2, -2]);
      expect(items.find((p) => p.source === "remember")!.rotation).toBe(-1.5);
      expect(items.every((p) => p.style.tape === undefined && p.style.corner === undefined)).toBe(true);
      expect(arrange("game", input("game", { type: withCorners }))).toEqual(
        arrange("game", input("game", { type: withCorners, variation: false })),
      );
    });

    it("variation on: tilts stay in range, the same entry repeats, two entries differ", () => {
      for (const id of ids) {
        for (const p of run(id).items) {
          if (p.kind === "photo") expect(Math.abs(p.rotation)).toBeLessThanOrEqual(4);
          else if (p.style.role === "note") expect(Math.abs(p.rotation)).toBeLessThanOrEqual(2);
        }
      }
      expect(run("entry-1")).toEqual(run("entry-1"));
      const tilts = (id: string) => run(id).items.map((p) => p.rotation);
      expect(tilts("entry-1")).not.toEqual(tilts("entry-2"));
    });

    it("a type with corners gets tape and corners per the seed; one without gets neither", () => {
      const taped = new Set<string>();
      let corners = 0;
      let untaped = 0;
      for (const id of ids) {
        const { items } = run(id, { type: withCorners });
        for (const p of items) {
          if (p.kind === "photo") {
            if (p.style.tape) {
              taped.add(p.style.tape);
              expect(p.style).toEqual({ role: "photo", mat: true, tape: p.style.tape });
            } else untaped++;
          }
        }
        const title = items.find((p) => p.style.role === "title")!;
        if (title.style.corner) {
          corners++;
          expect(["A", "B", "C"]).toContain(title.style.corner);
        }
      }
      expect(taped.size).toBeGreaterThan(0);
      expect(untaped).toBeGreaterThan(0);
      expect(corners).toBeGreaterThan(0);
      expect(corners).toBeLessThan(ids.length);
      for (const id of ids) {
        for (const p of run(id).items) expect(p.style.tape === undefined && p.style.corner === undefined).toBe(true);
        const slip = arrange("slip", { ...input("slip", { variation: true }), entry: { ...entryFor("slip"), id } });
        expect(slip.items.every((p) => p.style.tape === undefined && p.style.corner === undefined)).toBe(true);
      }
    });

    it("a type without a title puts its corner on the first note slip", () => {
      const untitled: EntryTypeDefinition = { ...types.day, canvas: { corners: ["A", "B"] } };
      const entry = (id: string): JournalEntry => ({ ...entryFor("day"), id, fields: { text: LONG }, photoIds: [] });
      const runDay = (id: string) =>
        arrange("day", { entry: entry(id), type: untitled, frameW: FRAME_W, measured: {}, photoAspect: {}, variation: true });
      let withCorner = 0;
      for (let i = 0; i < 12; i++) {
        const { items } = runDay(`d${i}`);
        const cornered = items.filter((p) => p.style.corner !== undefined);
        expect(cornered.length).toBeLessThanOrEqual(1);
        if (cornered.length === 1) {
          withCorner++;
          expect(cornered[0]).toBe(items.find((p) => p.style.role === "note"));
          expect(["A", "B"]).toContain(cornered[0].style.corner);
        }
        expect(runDay(`d${i}`).items).toEqual(items);
      }
      expect(withCorner).toBeGreaterThan(0);
      expect(withCorner).toBeLessThan(12);
    });
  });
});
