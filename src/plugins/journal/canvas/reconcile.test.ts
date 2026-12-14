import { journalEntryTypes } from "../entry-types";
import type { JournalEntry } from "../journal-service";
import { fullyInside, newFramePosition, PAGE_MARGIN, rotatedBounds } from "./geometry";
import { planReconcile, type ReconcilePlan } from "./reconcile";
import * as templates from "./templates";
import { arrange } from "./templates";
import type { CanvasFrame, CanvasItem, Rect } from "./types";

const typeOf = (id: string) => journalEntryTypes.find((t) => t.id === id);
const DAY = "2026-05-10";
const FRAME_W = 1 - 2 * PAGE_MARGIN;
const LONG = "A note that keeps going and wraps over a good number of lines on the page. ".repeat(4);

function entry(id: string, createdAt: number, typeId: string, fields: JournalEntry["fields"], photoIds: string[] = []): JournalEntry {
  return { id, day: DAY, typeId, fields, photoIds, links: [], createdAt, updatedAt: createdAt };
}

function plan(entries: JournalEntry[], frames: CanvasFrame[], items: CanvasItem[], photoAspect: Record<string, number> = {}, variation = false) {
  return planReconcile({ entries, typeOf, frames, items, photoAspect, variation });
}

/** Applies a plan the way the service does: new items get ids and `z = max + 1` in plan order. */
function apply(p: ReconcilePlan, frames: CanvasFrame[], items: CanvasItem[]) {
  let n = items.length;
  let z = Math.max(0, ...items.map((i) => i.z));
  const nextFrames = frames
    .filter((f) => !p.deleteFrameIds.includes(f.entryId))
    .map((f) => p.updateFrames.find((u) => u.entryId === f.entryId) ?? f)
    .concat(p.insertFrames);
  const nextItems = items
    .filter((i) => !p.deleteItemIds.includes(i.id))
    .map((i) => {
      const u = p.updateItems.find((x) => x.id === i.id);
      return u ? { ...i, ...u.t, style: u.style } : i;
    })
    .concat(p.insertItems.map((i) => ({ ...i, id: `item-${++n}`, z: ++z })));
  return { frames: nextFrames, items: nextItems };
}

function isEmpty(p: ReconcilePlan) {
  return Object.values(p).every((list) => list.length === 0);
}

const find = (items: CanvasItem[], entryId: string, source: string) =>
  items.find((i) => i.entryId === entryId && i.source === source)!;

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w - 1e-9 && a.x + a.w > b.x + 1e-9 && a.y < b.y + b.h - 1e-9 && a.y + a.h > b.y + 1e-9;

function dayItem(id: string, y: number): CanvasItem {
  return {
    id, day: DAY, entryId: null, kind: "text", source: null, body: "hello", style: { role: "note" },
    x: 0.3, y, w: 0.3, h: 0.1, rotation: 0, font: 0.045, z: 1, hidden: false, touched: false,
  };
}

/** Moves an entry's frame and linked items by `dy`, as a user drag would. */
function moveEntry(state: { frames: CanvasFrame[]; items: CanvasItem[] }, entryId: string, dy: number) {
  return {
    frames: state.frames.map((f) => (f.entryId === entryId ? { ...f, y: f.y + dy } : f)),
    items: state.items.map((i) => (i.entryId === entryId ? { ...i, y: i.y + dy } : i)),
  };
}

/** The entry's note measured taller by `dh` at the same width (D6). */
const measureTaller = (items: CanvasItem[], entryId: string, dh: number) =>
  items.map((i) => (i.entryId === entryId && i.kind === "field" ? { ...i, h: i.h + dh } : i));

describe("planReconcile", () => {
  it("old day stacks frames, idempotent", () => {
    const a = entry("a", 10, "journal.day", { text: "Morning walk" });
    const b = entry("b", 20, "journal.game", { game: "Celeste", rating: 4, remember: LONG }, ["m1"]);
    const c = entry("c", 30, "journal.feelings", { text: "Calm" });
    const p = plan([c, a, b], [], [], { m1: 1.5 });

    expect(p.insertFrames.map((f) => f.entryId)).toEqual(["a", "b", "c"]);
    p.insertFrames.forEach((f, i) => {
      const pos = newFramePosition(p.insertFrames.slice(0, i), []);
      expect(f).toMatchObject({ day: DAY, x: pos.x, y: pos.y, w: FRAME_W, sized: false });
      if (i > 0) expect(f.y).toBeGreaterThan(p.insertFrames[i - 1].y + p.insertFrames[i - 1].h);
    });

    const arranged = arrange("game", { entry: b, type: typeOf("journal.game"), frameW: FRAME_W, measured: {}, photoAspect: { m1: 1.5 } });
    const frameB = p.insertFrames[1];
    expect(frameB.h).toBe(arranged.height);
    const itemsB = p.insertItems.filter((i) => i.entryId === "b");
    expect(itemsB).toEqual(
      arranged.items.map((it) => ({
        day: DAY, entryId: "b", kind: it.kind, source: it.source, body: null, style: it.style,
        x: frameB.x + it.x, y: frameB.y + it.y, w: it.w, h: it.h, rotation: it.rotation, font: it.font,
        hidden: false, touched: false,
      })),
    );
    expect(p.insertItems.map((i) => i.entryId)).toEqual(["a", "b", "b", "b", "b", "c"]);

    const after = apply(p, [], []);
    expect(isEmpty(plan([a, b, c], after.frames, after.items, { m1: 1.5 }))).toBe(true);
  });

  it("places new frames below day items", () => {
    const note = dayItem("d1", 0.5);
    const p = plan([entry("a", 10, "journal.day", { text: "Hi" })], [], [note]);
    expect(p.insertFrames[0].y).toBeCloseTo(0.6 + 0.06);
  });

  it("untouched frame re-arranges", () => {
    const short = entry("a", 10, "journal.day", { text: "Short" }, ["m1"]);
    const start = apply(plan([short], [], []), [], []);
    const note = find(start.items, "a", "text");
    const photo = find(start.items, "a", "m1");
    const frame = start.frames[0];

    // The note got longer and the canvas measured it at its width (D6): what follows it moves down.
    const longer = { ...short, fields: { text: LONG } };
    const measuredItems = start.items.map((i) => (i.id === note.id ? { ...i, h: i.h + 0.2 } : i));
    const p = plan([longer], start.frames, measuredItems);
    expect(p.updateItems.map((u) => u.id)).toEqual([photo.id]);
    expect(p.updateItems[0].t.y).toBeCloseTo(photo.y + 0.2);
    expect(p.updateFrames).toHaveLength(1);
    expect(p.updateFrames[0].h).toBeCloseTo(frame.h + 0.2);
    expect(p.insertItems).toEqual([]);
    expect(p.deleteItemIds).toEqual([]);

    // A frame the user resized: items re-flow at its new width, but its height stays.
    const sized = [{ ...frame, w: 0.6, sized: true }];
    const q = plan([longer], sized, start.items);
    expect(q.updateItems.map((u) => u.id).sort()).toEqual([note.id, photo.id].sort());
    const newNote = q.updateItems.find((u) => u.id === note.id)!.t;
    expect(newNote.w).toBeLessThan(note.w);
    expect(newNote.h).toBeGreaterThan(note.h);
    expect(q.updateFrames).toEqual([]);
  });

  it("touched frame keeps positions on edit", () => {
    const game = entry("a", 10, "journal.game", { game: "Celeste", remember: "Fun" });
    const start = apply(plan([game], [], []), [], []);
    const title = find(start.items, "a", "game");
    const items = start.items.map((i) => (i.id === title.id ? { ...i, x: i.x + 0.1, touched: true } : i));
    const roomy = [{ ...start.frames[0], h: 2 }];

    const edited = { ...game, fields: { game: "Celeste", remember: LONG, rating: 5 }, photoIds: ["m9"] };
    const p = plan([edited], roomy, items, { m9: 1 });
    expect(p.updateItems).toEqual([]);
    expect(p.updateFrames).toEqual([]);
    expect(p.insertItems.map((i) => `${i.kind}:${i.source}`).sort()).toEqual(["field:rating", "photo:m9"]);
    const frameRect = roomy[0];
    const placed = p.insertItems;
    for (const it of placed) {
      expect(fullyInside(it, frameRect)).toBe(true);
      for (const other of [...items, ...placed]) {
        if (other === it) continue;
        expect(overlaps(rotatedBounds(it), rotatedBounds(other))).toBe(false);
      }
    }

    // No room left inside: the photo goes below the lowest item and the frame grows to fit it.
    const tight = plan([{ ...game, photoIds: ["m9"] }], start.frames, items, { m9: 1 });
    expect(tight.insertItems).toHaveLength(1);
    const photo = tight.insertItems[0];
    const lowest = Math.max(...items.map((i) => rotatedBounds(i).y + rotatedBounds(i).h));
    expect(rotatedBounds(photo).y).toBeGreaterThanOrEqual(lowest);
    expect(tight.updateFrames).toHaveLength(1);
    const grown = tight.updateFrames[0];
    expect(grown.h).toBeGreaterThan(start.frames[0].h);
    expect(fullyInside(photo, grown)).toBe(true);

    // A sized frame never grows.
    const sizedTight = plan([{ ...game, photoIds: ["m9"] }], [{ ...start.frames[0], sized: true }], items, { m9: 1 });
    expect(sizedTight.insertItems).toHaveLength(1);
    expect(sizedTight.updateFrames).toEqual([]);
  });

  it("photo removed", () => {
    const e = entry("a", 10, "journal.day", { text: "Hi" }, ["m1", "m2"]);
    const start = apply(plan([e], [], []), [], []);
    const m1 = find(start.items, "a", "m1");
    const p = plan([{ ...e, photoIds: ["m2"] }], start.frames, start.items);
    expect(p.deleteItemIds).toEqual([m1.id]);
    expect(p.insertItems).toEqual([]);

    const touched = start.items.map((i) => ({ ...i, touched: true }));
    expect(plan([{ ...e, photoIds: ["m2"] }], start.frames, touched).deleteItemIds).toEqual([m1.id]);
  });

  it("emptied field keeps its row", () => {
    const game = entry("a", 10, "journal.game", { game: "Celeste", remember: "Fun" });
    const start = apply(plan([game], [], []), [], []);
    const note = find(start.items, "a", "remember");
    const emptied = { ...game, fields: { game: "Celeste", remember: "" } };
    const p = plan([emptied], start.frames, start.items);
    expect(p.deleteItemIds).toEqual([]);
    expect(p.insertItems).toEqual([]);
    expect(p.updateItems.map((u) => u.id)).not.toContain(note.id);
    const after = apply(p, start.frames, start.items);
    expect(find(after.items, "a", "remember")).toEqual(note);
  });

  it("deletes frames and items whose entry is gone", () => {
    const a = entry("a", 10, "journal.day", { text: "Stay" });
    const b = entry("b", 20, "journal.day", { text: "Go" });
    const start = apply(plan([a, b], [], []), [], []);
    const p = plan([a], start.frames, start.items);
    expect(p.deleteFrameIds).toEqual(["b"]);
    expect(p.deleteItemIds).toEqual(start.items.filter((i) => i.entryId === "b").map((i) => i.id));
    expect(p.updateFrames).toEqual([]);
    expect(p.updateItems).toEqual([]);
  });

  it("never touches day items", () => {
    const e = entry("a", 10, "journal.day", { text: "Hi" }, ["m1"]);
    const start = apply(plan([e], [], []), [], []);
    const inside = dayItem("d1", start.frames[0].y + 0.05);
    const items = [...start.items, inside];
    const plans = [
      plan([{ ...e, fields: { text: LONG } }], start.frames, items),
      plan([{ ...e, photoIds: ["m1", "m2"] }], start.frames, items.map((i) => (i.entryId ? { ...i, touched: true } : i))),
      plan([], start.frames, items),
    ];
    for (const p of plans) {
      expect(p.deleteItemIds).not.toContain("d1");
      expect(p.updateItems.map((u) => u.id)).not.toContain("d1");
    }
  });

  it("arranges a new frame's entry once", () => {
    const spy = jest.spyOn(templates, "arrange");
    try {
      plan([entry("a", 10, "journal.day", { text: "Hi" }, ["m1"])], [], []);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  describe("a frame that grows pushes down what lies below it (R6)", () => {
    it("untouched re-arrange: later frames, their items and day items below move by the growth", () => {
      const a = entry("a", 10, "journal.day", { text: "Short" }, ["m1"]);
      const b = entry("b", 20, "journal.day", { text: "Below" });
      const c = entry("c", 30, "journal.day", { text: "New" });
      const start = apply(plan([a, b], [], []), [], []);
      const [fa, fb] = start.frames;
      const inside = dayItem("in", fa.y + 0.05);
      const below = dayItem("below", fb.y + fb.h + 0.1);
      const items = [...measureTaller(start.items, "a", 0.2), inside, below];

      const p = plan([a, b, c], start.frames, items);
      const grownA = p.updateFrames.find((f) => f.entryId === "a")!;
      const movedB = p.updateFrames.find((f) => f.entryId === "b")!;
      expect(grownA).toEqual({ ...fa, h: expect.closeTo(fa.h + 0.2, 6) });
      expect(movedB).toEqual({ ...fb, y: expect.closeTo(fb.y + 0.2, 6) });
      const t = (id: string) => p.updateItems.find((u) => u.id === id)?.t;
      expect(t("in")).toBeUndefined();
      expect(t("below")).toEqual({ x: below.x, y: expect.closeTo(below.y + 0.2, 6), w: below.w, h: below.h, rotation: 0, font: below.font });
      for (const i of start.items.filter((x) => x.entryId === "b")) expect(t(i.id)!.y).toBeCloseTo(i.y + 0.2, 6);
      expect(t(find(start.items, "a", "m1").id)!.y).toBeCloseTo(find(start.items, "a", "m1").y + 0.2, 6);
      // The new frame goes below the moved content.
      expect(p.insertFrames.map((f) => f.entryId)).toEqual(["c"]);
      expect(p.insertFrames[0].y).toBeCloseTo(below.y + 0.2 + below.h + 0.06, 6);

      const after = apply(p, start.frames, items);
      expect(after.items.every((i) => !i.touched)).toBe(true);
      expect(after.frames.every((f) => !f.sized)).toBe(true);
      expect(isEmpty(plan([a, b, c], after.frames, after.items))).toBe(true);
    });

    it("touched growth: a new item that grows the frame moves what lies below", () => {
      const a = entry("a", 10, "journal.day", { text: "Hi" });
      const b = entry("b", 20, "journal.day", { text: "Below" });
      const start = apply(plan([a, b], [], []), [], []);
      const [fa, fb] = start.frames;
      const below = dayItem("below", fb.y + fb.h + 0.1);
      const items = [...start.items.map((i) => (i.entryId === "a" ? { ...i, touched: true } : i)), below];
      const withPhoto = { ...a, photoIds: ["m9"] };

      const p = plan([withPhoto, b], start.frames, items, { m9: 1 });
      const grownA = p.updateFrames.find((f) => f.entryId === "a")!;
      const d = grownA.h - fa.h;
      expect(d).toBeGreaterThan(0.001);
      expect(p.updateFrames.find((f) => f.entryId === "b")).toEqual({ ...fb, y: expect.closeTo(fb.y + d, 6) });
      expect(p.updateItems.find((u) => u.id === "below")!.t.y).toBeCloseTo(below.y + d, 6);
      for (const i of start.items.filter((x) => x.entryId === "b")) {
        expect(p.updateItems.find((u) => u.id === i.id)!.t.y).toBeCloseTo(i.y + d, 6);
      }
      expect(fullyInside(p.insertItems[0], grownA)).toBe(true);

      const after = apply(p, start.frames, items);
      expect(isEmpty(plan([withPhoto, b], after.frames, after.items, { m9: 1 }))).toBe(true);
    });

    it("several growths apply top to bottom, each from positions already moved", () => {
      const a = entry("a", 10, "journal.day", { text: `Made first, now lower. ${LONG}` });
      const b = entry("b", 20, "journal.day", { text: `Made second, now on top. ${LONG}` });
      const start = apply(plan([a, b], [], []), [], []);
      const [fa0, fb0] = start.frames;
      // The user swapped them: b on top, a below it.
      let state = moveEntry(start, "b", PAGE_MARGIN - fb0.y);
      state = moveEntry(state, "a", PAGE_MARGIN + fb0.h + 0.06 - fa0.y);
      expect(isEmpty(plan([a, b], state.frames, state.items))).toBe(true);
      const fa = state.frames.find((f) => f.entryId === "a")!;
      const fb = state.frames.find((f) => f.entryId === "b")!;
      const below = dayItem("below", fa.y + fa.h + 0.1);
      const items = [...measureTaller(measureTaller(state.items, "a", 0.2), "b", 0.1), below];

      const p = plan([a, b], state.frames, items);
      // A slip's tilt makes its bounds grow a touch less than its height.
      const grownB = p.updateFrames.find((f) => f.entryId === "b")!;
      const dB = grownB.h - fb.h;
      expect(dB).toBeCloseTo(0.1, 3);
      expect(grownB).toEqual({ ...fb, h: fb.h + dB });
      const grownA = p.updateFrames.find((f) => f.entryId === "a")!;
      const dA = grownA.h - fa.h;
      expect(dA).toBeCloseTo(0.2, 3);
      expect(grownA).toEqual({ ...fa, y: expect.closeTo(fa.y + dB, 9), h: fa.h + dA });
      expect(p.updateItems.find((u) => u.id === "below")!.t.y).toBeCloseTo(below.y + dB + dA, 9);

      const after = apply(p, state.frames, items);
      expect(isEmpty(plan([a, b], after.frames, after.items))).toBe(true);
    });
  });

  describe("variation", () => {
    const ids = Array.from({ length: 12 }, (_, i) => `v${i}`);
    const rect = (i: CanvasItem) => ({ x: i.x, y: i.y, w: i.w, h: i.h, font: i.font });
    const styleOf = (items: CanvasItem[], entryId: string) =>
      items.filter((i) => i.entryId === entryId).map((i) => [i.source, i.rotation, i.style]);

    it("variation toggle leaves touched frames alone", () => {
      // Find an id whose variation layout differs (tape or corner) from the plain one.
      const pick = ids.find((id) => {
        const e = entry(id, 10, "journal.game", { game: "Celeste" }, ["m1", "m2", "m3"]);
        const on = apply(plan([e], [], [], {}, true), [], []);
        return on.items.some((i) => i.style.tape !== undefined) && on.items.some((i) => i.style.corner !== undefined);
      })!;
      expect(pick).toBeDefined();
      const a = entry(pick, 10, "journal.game", { game: "Celeste" }, ["m1", "m2", "m3"]);
      const b = entry(`${pick}b`, 20, "journal.game", { game: "Hades" }, ["m1", "m2", "m3"]);
      const start = apply(plan([a, b], [], [], {}, false), [], []);
      const items = start.items.map((i) => (i.entryId === b.id ? { ...i, touched: true } : i));

      const p = plan([a, b], start.frames, items, {}, true);
      const after = apply(p, start.frames, items);
      expect(styleOf(after.items, a.id)).not.toEqual(styleOf(start.items, a.id));
      expect(after.items.filter((i) => i.entryId === a.id).some((i) => i.style.tape !== undefined)).toBe(true);
      expect(after.items.filter((i) => i.entryId === a.id).some((i) => i.style.corner !== undefined)).toBe(true);
      // Frame a may grow and move b down as a whole; b's items keep their place inside it.
      const fb0 = start.frames.find((f) => f.entryId === b.id)!;
      const fb1 = after.frames.find((f) => f.entryId === b.id)!;
      const before = items.filter((i) => i.entryId === b.id);
      for (const i of before) {
        const now = after.items.find((x) => x.id === i.id)!;
        expect(rect({ ...now, y: now.y - fb1.y })).toEqual(rect({ ...i, y: i.y - fb0.y }));
        expect(now.rotation).toBe(i.rotation);
        expect(now.style).toEqual(i.style);
      }
    });

    it("turning variation off removes tape and corners from untouched frames", () => {
      const pick = ids.find((id) => {
        const e = entry(id, 10, "journal.game", { game: "Celeste" }, ["m1", "m2", "m3"]);
        return apply(plan([e], [], [], {}, true), [], []).items.some((i) => i.style.tape !== undefined);
      })!;
      const e = entry(pick, 10, "journal.game", { game: "Celeste" }, ["m1", "m2", "m3"]);
      const on = apply(plan([e], [], [], {}, true), [], []);
      expect(on.items.some((i) => i.style.tape !== undefined)).toBe(true);
      const off = apply(plan([e], on.frames, on.items, {}, false), on.frames, on.items);
      expect(off.items.every((i) => i.style.tape === undefined && i.style.corner === undefined)).toBe(true);
      expect(off.items.filter((i) => i.kind === "photo").map((i) => i.rotation)).toEqual([-3, 2, -2]);
    });

    it("re-planning with variation on is idempotent", () => {
      const e = entry("idem", 10, "journal.game", { game: "Celeste", remember: LONG }, ["m1"]);
      const first = apply(plan([e], [], [], { m1: 1.5 }, true), [], []);
      const again = plan([e], first.frames, first.items, { m1: 1.5 }, true);
      expect(isEmpty(again)).toBe(true);
    });
  });
});
