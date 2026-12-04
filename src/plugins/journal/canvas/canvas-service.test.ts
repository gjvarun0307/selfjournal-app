jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import type { Db } from "@/core/db/types";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { createJournalService } from "../journal-service";
import { CanvasInvalidError, carriedBy, createCanvasService, getCanvasService } from "./canvas-service";
import { parseDoodle } from "./doodle";
import { contentBottom, fullyInside, pageHeight } from "./geometry";
import { estimateTextHeight, FONT } from "./text-size";
import type { CanvasItem, Transform } from "./types";

const DAY = "2026-05-10";

async function setup(random?: () => number) {
  const services = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, services);
  await host.start();
  const ctx = host.contextFor("journal");
  const lookup = (id: string) => host.entryType(id);
  let n = 0;
  let t = 1000;
  const now = () => (t += 10);
  const journal = createJournalService(ctx, lookup, { now, randomId: () => `e-${++n}` });
  const canvas = createCanvasService(ctx, lookup, { now, randomId: () => `c-${++n}`, random });
  const photo = async () => (await services.media.importImage("file:///cache/x.jpg")).id;
  return { services, host, ctx, lookup, journal, canvas, photo };
}

function gifBytes(w: number, h: number): Uint8Array {
  const b = new Uint8Array(64);
  b.set(Buffer.from("GIF89a"), 0);
  b[6] = w & 0xff;
  b[7] = w >> 8;
  b[8] = h & 0xff;
  b[9] = h >> 8;
  return b;
}
/** Imports a GIF of the given header size into the test media store; pending until committed. */
async function importGif(services: { media: unknown }, w: number, h: number): Promise<string> {
  const media = services.media as import("@/core/media/test-media").TestMedia;
  media.prep.sources.set("file:///cache/g.gif", gifBytes(w, h));
  return (await media.importGif("file:///cache/g.gif")).id;
}

const LONG = "A note that keeps going and wraps over a good number of lines on the page. ".repeat(4);

/** A day item written straight to the table, so it starts untouched at an exact spot. */
async function insertDayItem(db: Db, id: string, t: Transform, z = 100) {
  await db.run(
    `INSERT INTO journal_canvas_items (id, day, entry_id, kind, source, body, style, x, y, w, h, rotation, font, z,
       hidden, touched, created_at, updated_at) VALUES (?, ?, NULL, 'text', NULL, 'note', '{}', ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, 1)`,
    [id, DAY, t.x, t.y, t.w, t.h, t.rotation, t.font, z],
  );
}

const byId = (items: CanvasItem[], id: string) => items.find((i) => i.id === id)!;
const rect = (i: Transform) => ({ x: i.x, y: i.y, w: i.w, h: i.h, rotation: i.rotation, font: i.font });
/** `t` within float noise (clamping re-derives x and y from the centre). */
const near = (t: Transform) => ({
  x: expect.closeTo(t.x, 9),
  y: expect.closeTo(t.y, 9),
  w: expect.closeTo(t.w, 9),
  h: expect.closeTo(t.h, 9),
  rotation: t.rotation,
  font: t.font === null ? null : expect.closeTo(t.font, 9),
});

const stamps = (db: { all<T>(sql: string): Promise<T[]> }) =>
  Promise.all([
    db.all<unknown>("SELECT id, updated_at FROM journal_canvas_items ORDER BY id"),
    db.all<unknown>("SELECT * FROM journal_frames ORDER BY entry_id"),
  ]);

describe("CanvasService", () => {
  it("load reconciles a day: frames, items by z, entries by id and the page height", async () => {
    const { services, journal, canvas, photo } = await setup();
    await canvas.setVariation(false);
    const m = await photo();
    const a = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Morning" }, photoIds: [m] });
    const b = await journal.create({ day: DAY, typeId: "journal.game", fields: { game: "Celeste", rating: 4 }, photoIds: [] });
    await journal.create({ day: "2026-05-11", typeId: "journal.day", fields: { text: "Other day" }, photoIds: [] });

    const first = await canvas.load(DAY);
    expect(first.day).toBe(DAY);
    expect(first.frames.map((f) => f.entryId)).toEqual([a.id, b.id]);
    expect(first.frames[1].y).toBeGreaterThan(first.frames[0].y + first.frames[0].h);
    expect(first.items.map((i) => `${i.entryId}:${i.kind}:${i.source}`).sort()).toEqual(
      [`${a.id}:field:text`, `${a.id}:photo:${m}`, `${b.id}:field:game`, `${b.id}:field:rating`].sort(),
    );
    const zs = first.items.map((i) => i.z);
    expect(zs).toEqual([...zs].sort((x, y) => x - y));
    expect(new Set(zs).size).toBe(zs.length);
    expect(first.items.every((i) => i.day === DAY && !i.hidden && !i.touched && i.body === null)).toBe(true);
    expect(first.items.find((i) => i.kind === "photo")!.style).toEqual({ role: "photo", mat: true });
    expect(Object.keys(first.entries).sort()).toEqual([a.id, b.id].sort());
    expect(first.entries[a.id]).toEqual(a);
    expect(first.height).toBe(pageHeight(contentBottom(first.frames, first.items), 2));
    expect((await canvas.load(DAY, 3)).height).toBe(pageHeight(contentBottom(first.frames, first.items), 3));

    const before = await stamps(services.db);
    const second = await canvas.load(DAY);
    expect(await stamps(services.db)).toEqual(before);
    expect(second).toEqual(first);
  });

  it("sizes linked photos from the media store's aspect", async () => {
    const { services, journal, canvas, photo } = await setup();
    const m = await photo();
    jest.spyOn(services.media, "info").mockResolvedValue({ id: m, mime: "image/jpeg", width: 200, height: 100 });
    await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Wide" }, photoIds: [m] });
    const item = (await canvas.load(DAY)).items.find((i) => i.kind === "photo")!;
    expect(item.h).toBeCloseTo(item.w / 2);
  });

  it("a later load adds new linked items on top and keeps the others' ids", async () => {
    const { journal, canvas, photo } = await setup();
    const e = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "One" }, photoIds: [] });
    const first = await canvas.load(DAY);
    const m = await photo();
    await journal.update(e.id, { fields: { text: "One and two" }, photoIds: [m] });
    const second = await canvas.load(DAY);
    const note = second.items.find((i) => i.kind === "field")!;
    expect(note.id).toBe(first.items[0].id);
    const added = second.items.find((i) => i.kind === "photo")!;
    expect(added.source).toBe(m);
    expect(added.z).toBe(first.items[0].z + 1);
  });

  it("serializes overlapping loads, so the canvas is built once", async () => {
    const { services, journal, canvas } = await setup();
    await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Hi" }, photoIds: [] });
    const [x, y] = await Promise.all([canvas.load(DAY), canvas.load(DAY)]);
    expect(y).toEqual(x);
    expect(await services.db.all("SELECT * FROM journal_frames")).toHaveLength(1);
  });

  it("load never calls subscribers", async () => {
    const { journal, canvas } = await setup();
    await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Hi" }, photoIds: [] });
    const fn = jest.fn();
    canvas.subscribe(fn);
    await canvas.load(DAY);
    await canvas.load(DAY);
    expect(fn).not.toHaveBeenCalled();
  });

  it("view defaults to cards; setView persists and notifies", async () => {
    const { ctx, lookup, canvas } = await setup();
    expect(await canvas.view()).toBe("cards");
    const fn = jest.fn();
    const off = canvas.subscribe(fn);
    await canvas.setView("canvas");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(await createCanvasService(ctx, lookup).view()).toBe("canvas");
    off();
    await canvas.setView("cards");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(await canvas.view()).toBe("cards");
  });

  it("getCanvasService memoizes per context", async () => {
    const { ctx, lookup } = await setup();
    expect(getCanvasService(ctx, lookup)).toBe(getCanvasService(ctx, lookup));
  });

  it("stores each frame's createdAt as its entry's", async () => {
    const { journal, canvas } = await setup();
    const a = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "One" }, photoIds: [] });
    const b = await journal.create({ day: DAY, typeId: "journal.day", fields: { text: "Two" }, photoIds: [] });
    const day = await canvas.load(DAY);
    expect(day.frames.map((f) => f.createdAt)).toEqual([a.createdAt, b.createdAt]);
  });

  describe("stickers and variation", () => {
    const at = { x: 0.5, y: 0.5 };
    const blossom = { emoji: "🌸", label: "Cherry blossom", source: null };

    it("addSticker centres an 0.18 square on top, selected-ready", async () => {
      const { canvas, services } = await setup();
      await insertDayItem(services.db, "low", { x: 0.1, y: 0.1, w: 0.2, h: 0.1, rotation: 0, font: 0.04 }, 5);
      const s = await canvas.addSticker(DAY, blossom, at);
      expect(s.kind).toBe("sticker");
      expect(s.w).toBe(0.18);
      expect(s.h).toBe(0.18);
      expect(s.x + s.w / 2).toBeCloseTo(0.5, 9);
      expect(s.y + s.h / 2).toBeCloseTo(0.5, 9);
      expect(s.z).toBe(6);
      expect(s.body).toBe("🌸");
      expect(s.source).toBeNull();
      expect(s.style).toEqual({ label: "Cherry blossom" });
      const stored = byId((await canvas.load(DAY)).items, s.id);
      expect(stored.style).toEqual({ label: "Cherry blossom" });
    });

    it("addSticker keeps an achievement id and tier", async () => {
      const { canvas } = await setup();
      const s = await canvas.addSticker(DAY, { emoji: "📖", label: "First page", source: "journal.first", tier: "gold" }, at);
      expect(s.source).toBe("journal.first");
      expect(s.style).toEqual({ label: "First page", tier: "gold" });
    });

    it("addSticker tilts in -8..8 with variation on, 0 with it off", async () => {
      const hi = await setup(() => 1);
      expect((await hi.canvas.addSticker(DAY, blossom, at)).rotation).toBe(8);
      const lo = await setup(() => 0);
      expect((await lo.canvas.addSticker(DAY, blossom, at)).rotation).toBe(-8);
      await lo.canvas.setVariation(false);
      expect((await lo.canvas.addSticker(DAY, blossom, at)).rotation).toBe(0);
    });

    it("addTape stores the colour name, 0.36 × 0.065, tilt in -12…12 (0 with variation off)", async () => {
      const hi = await setup(() => 1);
      const t = await hi.canvas.addTape(DAY, "sage", at);
      expect(t).toMatchObject({ kind: "tape", body: null, source: null, w: 0.36, h: 0.065, rotation: 12 });
      expect(t.style).toEqual({ tape: "sage" });
      expect(byId((await hi.canvas.load(DAY)).items, t.id).style).toEqual({ tape: "sage" });
      expect(t.x + t.w / 2).toBeCloseTo(0.5, 9);
      const lo = await setup(() => 0);
      expect((await lo.canvas.addTape(DAY, "rose", at)).rotation).toBe(-12);
      await lo.canvas.setVariation(false);
      expect((await lo.canvas.addTape(DAY, "rose", at)).rotation).toBe(0);
    });

    it("addDoodle stores the box and body, on top", async () => {
      const { canvas } = await setup();
      const first = await canvas.addTape(DAY, "sage", at);
      const d = (await canvas.addDoodle(DAY, [{ pen: "blue", width: 0.012, pts: [0.2, 0.3, 0.4, 0.3, 0.4, 0.5] }]))!;
      expect(d).toMatchObject({ kind: "doodle", rotation: 0, source: null, style: {}, z: first.z + 1 });
      expect(d.x).toBeCloseTo(0.194, 9);
      expect(d.w).toBeCloseTo(0.212, 9);
      expect(parseDoodle(d.body)!.strokes[0].pen).toBe("blue");
      expect(byId((await canvas.load(DAY)).items, d.id).body).toBe(d.body);
    });

    it("addDoodle stores a dot at its drawn scale", async () => {
      const { canvas } = await setup();
      const d = (await canvas.addDoodle(DAY, [{ pen: "ink", width: 0.012, pts: [0.5, 0.5] }]))!;
      expect(d.w).toBeCloseTo(0.08, 9);
      expect(d.x + d.w / 2).toBeCloseTo(0.5, 9);
      expect(d.y + d.h / 2).toBeCloseTo(0.5, 9);
      expect(parseDoodle(d.body)!.strokes[0].size * d.w).toBeCloseTo(0.012, 9);
    });

    it("addDoodle with no points adds nothing and doesn't notify", async () => {
      const { canvas } = await setup();
      const listener = jest.fn();
      canvas.subscribe(listener);
      expect(await canvas.addDoodle(DAY, [{ pen: "ink", width: 0.012, pts: [] }])).toBeNull();
      expect(listener).not.toHaveBeenCalled();
      expect((await canvas.load(DAY)).items).toHaveLength(0);
    });

    it("addTape refuses an unknown colour", async () => {
      const { canvas } = await setup();
      await expect(canvas.addTape(DAY, "red" as never, at)).rejects.toBeInstanceOf(CanvasInvalidError);
    });

    it("addSticker refuses a blank emoji or label", async () => {
      const { canvas } = await setup();
      await expect(canvas.addSticker(DAY, { ...blossom, emoji: "  " }, at)).rejects.toBeInstanceOf(CanvasInvalidError);
      await expect(canvas.addSticker(DAY, { ...blossom, label: "" }, at)).rejects.toBeInstanceOf(CanvasInvalidError);
    });

    it("load passes the variation setting", async () => {
      const { journal, canvas, photo } = await setup();
      const ids = [await photo(), await photo(), await photo()];
      await journal.create({ day: DAY, typeId: "journal.game", fields: { game: "Celeste" }, photoIds: ids });
      await canvas.setVariation(false);
      const off = await canvas.load(DAY);
      expect(off.items.filter((i) => i.kind === "photo").map((i) => i.rotation)).toEqual([-3, 2, -2]);
      await canvas.setVariation(true);
      const on = await canvas.load(DAY);
      expect(on.items.filter((i) => i.kind === "photo").map((i) => i.rotation)).not.toEqual([-3, 2, -2]);
    });

    it("variation defaults on; setVariation(false) notifies and persists", async () => {
      const { canvas } = await setup();
      expect(await canvas.variation()).toBe(true);
      const listener = jest.fn();
      canvas.subscribe(listener);
      await canvas.setVariation(false);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(await canvas.variation()).toBe(false);
      await canvas.setVariation(true);
      expect(await canvas.variation()).toBe(true);
    });
  });

  describe("mutations", () => {
    async function withNote(text = "Hi", photos = 0) {
      const s = await setup();
      const photoIds: string[] = [];
      for (let i = 0; i < photos; i++) photoIds.push(await s.photo());
      const entry = await s.journal.create({ day: DAY, typeId: "journal.day", fields: { text }, photoIds });
      const day = await s.canvas.load(DAY);
      const note = day.items.find((i) => i.kind === "field")!;
      return { ...s, entry, day, note };
    }

    it("moveFrame carries only fully-inside items", async () => {
      const { services, canvas, entry } = await withNote();
      await services.db.run("UPDATE journal_frames SET x = 0.04, y = 0.1, w = 0.92, h = 0.6, sized = 1 WHERE entry_id = ?", [entry.id]);
      const frame = { x: 0.04, y: 0.1, w: 0.92, h: 0.6 };
      const inside = { x: 0.2, y: 0.3, w: 0.3, h: 0.1, rotation: 0, font: 0.045 };
      const crossing = { x: 0.8, y: 0.3, w: 0.3, h: 0.1, rotation: 0, font: 0.045 };
      // Its unrotated box is inside, but turned 45° its corners cross the bottom.
      const tilted = { x: 0.4, y: 0.52, w: 0.3, h: 0.16, rotation: 45, font: 0.045 };
      expect(fullyInside({ ...tilted, rotation: 0 }, frame)).toBe(true);
      await insertDayItem(services.db, "in", inside, 1);
      await insertDayItem(services.db, "cross", crossing, 2);
      await insertDayItem(services.db, "tilt", tilted, 3);
      const items = (await canvas.load(DAY)).items;
      expect(carriedBy(frame, items.filter((i) => i.entryId === null))).toEqual(["in"]);

      await canvas.moveFrame(entry.id, 0, 0.5);
      const after = await canvas.load(DAY);
      expect(after.frames[0]).toMatchObject({ ...frame, y: 0.6 });
      expect(rect(byId(after.items, "in"))).toEqual({ ...inside, y: expect.closeTo(0.8, 9) });
      expect(byId(after.items, "in").touched).toBe(false);
      expect(rect(byId(after.items, "cross"))).toEqual(crossing);
      expect(rect(byId(after.items, "tilt"))).toEqual(tilted);
    });

    it("moveFrame clamps the frame and carries items by the delta it really moved", async () => {
      const { canvas, entry, day, note } = await withNote();
      const frame = day.frames[0];
      await canvas.moveFrame(entry.id, -1, -1);
      const after = await canvas.load(DAY);
      expect(after.frames[0]).toMatchObject({ x: 0, y: 0, w: frame.w, h: frame.h });
      const moved = byId(after.items, note.id);
      expect(moved.x).toBeCloseTo(note.x - frame.x, 9);
      expect(moved.y).toBeCloseTo(note.y - frame.y, 9);
    });

    it("setTransform clamps and marks the item touched; a later load leaves the entry's items alone", async () => {
      const { canvas, journal, entry, note } = await withNote("Hi", 1);
      await canvas.setTransform(note.id, { ...rect(note), x: 1.5 - note.w / 2 });
      const day = await canvas.load(DAY);
      const moved = byId(day.items, note.id);
      expect(moved.x + moved.w / 2).toBeCloseTo(1, 9);
      expect(moved.touched).toBe(true);

      await journal.update(entry.id, { fields: { text: LONG }, photoIds: entry.photoIds });
      const later = await canvas.load(DAY);
      for (const i of day.items) expect(rect(byId(later.items, i.id))).toEqual(rect(i));
    });

    it("resizeFrame clamps, sets sized and moves no items; a longer note later keeps the height", async () => {
      const { services, canvas, journal, entry } = await withNote("Hi", 1);
      const rows = () => services.db.all("SELECT * FROM journal_canvas_items ORDER BY id");
      const before = await rows();
      await canvas.resizeFrame(entry.id, 0.1, 0.05);
      expect(await rows()).toEqual(before);
      expect((await canvas.load(DAY)).frames[0]).toMatchObject({ w: 0.3, h: 0.15, sized: true });

      await canvas.resizeFrame(entry.id, 0.8, 0.5);
      expect((await canvas.load(DAY)).frames[0]).toMatchObject({ w: 0.8, h: 0.5, sized: true });
      await journal.update(entry.id, { fields: { text: LONG }, photoIds: [] });
      expect((await canvas.load(DAY)).frames[0].h).toBe(0.5);
    });

    it("toFront and toBack change the z order", async () => {
      const { canvas, day } = await withNote("Hi", 2);
      const [first, second, third] = day.items.map((i) => i.id);
      await canvas.toBack(third);
      expect((await canvas.load(DAY)).items.map((i) => i.id)).toEqual([third, first, second]);
      await canvas.toFront(third);
      await canvas.toFront(first);
      expect((await canvas.load(DAY)).items.map((i) => i.id)).toEqual([second, third, first]);
    });

    it("hide and showHidden; hide rejects a day item", async () => {
      const { canvas, entry, day } = await withNote("Hi", 1);
      for (const i of day.items) await canvas.hide(i.id);
      expect((await canvas.load(DAY)).items.every((i) => i.hidden)).toBe(true);
      await canvas.showHidden(entry.id);
      expect((await canvas.load(DAY)).items.every((i) => !i.hidden)).toBe(true);
      const text = await canvas.addText(DAY, "Day note", { x: 0.5, y: 1.5 });
      await expect(canvas.hide(text.id)).rejects.toThrow(CanvasInvalidError);
      expect(byId((await canvas.load(DAY)).items, text.id).hidden).toBe(false);
    });

    it("addText rejects a blank note; addText and editText store the trimmed text", async () => {
      const { services, canvas, day, note } = await withNote();
      await expect(canvas.addText(DAY, "  ", { x: 0.5, y: 1 })).rejects.toThrow(CanvasInvalidError);
      expect(await services.db.all("SELECT id FROM journal_canvas_items WHERE entry_id IS NULL")).toEqual([]);

      const added = await canvas.addText(DAY, "  A thought  ", { x: 0.5, y: 1 });
      const h = estimateTextHeight("A thought", 0.5, FONT.dayNote, true, "hand");
      expect(added).toMatchObject({
        day: DAY, entryId: null, kind: "text", source: null, body: "A thought", style: { role: "note", tint: "sand", hand: true },
        w: 0.5, h, rotation: 0, font: FONT.dayNote, hidden: false, touched: false,
      });
      expect(added.x).toBeCloseTo(0.25, 9);
      expect(added.y).toBeCloseTo(1 - h / 2, 9);
      expect(added.z).toBe(Math.max(...day.items.map((i) => i.z)) + 1);
      expect(byId((await canvas.load(DAY)).items, added.id)).toEqual(added);

      await canvas.editText(added.id, "  Another thought \n");
      expect(byId((await canvas.load(DAY)).items, added.id).body).toBe("Another thought");
      await expect(canvas.editText(added.id, " ")).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.editText(note.id, "Linked")).rejects.toThrow(CanvasInvalidError);
      expect(byId((await canvas.load(DAY)).items, added.id).body).toBe("Another thought");
    });

    it("addText(…, false) is plain, and editText switches hand", async () => {
      const { canvas } = await withNote();
      const plain = await canvas.addText(DAY, "Plain words", { x: 0.5, y: 1 }, false);
      expect(plain.style.hand).toBe(false);
      expect(plain.h).toBeCloseTo(estimateTextHeight("Plain words", 0.5, FONT.dayNote, true, "app"), 9);
      await canvas.editText(plain.id, "Plain words", true);
      expect(byId((await canvas.load(DAY)).items, plain.id).style).toMatchObject({ role: "note", tint: "sand", hand: true });
      await canvas.editText(plain.id, "Other words");
      expect(byId((await canvas.load(DAY)).items, plain.id).style.hand).toBe(true);
      await canvas.editText(plain.id, "Other words", false);
      expect(byId((await canvas.load(DAY)).items, plain.id).style.hand).toBe(false);
    });

    it("addPhoto commits its media; removeDayItem deletes the row and the media; neither touches linked items", async () => {
      const { services, canvas, photo, note, day } = await withNote();
      const m = await photo();
      const added = await canvas.addPhoto(DAY, m, { x: 0.5, y: 1 });
      expect(await services.db.all("SELECT id FROM media WHERE pending = 1")).toEqual([]);
      expect(added).toMatchObject({ kind: "photo_day", source: m, entryId: null, w: 0.45, style: { role: "photo", mat: true } });
      expect(added.h).toBeCloseTo(0.45 * (3 / 4), 9);
      expect(added.y).toBeCloseTo(1 - added.h / 2, 9);
      expect(added.z).toBe(Math.max(...day.items.map((i) => i.z)) + 1);

      const remove = jest.spyOn(services.media, "remove");
      await canvas.removeDayItem(added.id);
      expect(remove).toHaveBeenCalledWith([m]);
      expect(await services.media.info(m)).toBeNull();
      expect((await canvas.load(DAY)).items.map((i) => i.id)).toEqual([note.id]);

      await expect(canvas.removeDayItem(note.id)).rejects.toThrow(CanvasInvalidError);
      expect((await canvas.load(DAY)).items.map((i) => i.id)).toEqual([note.id]);
      expect(remove).toHaveBeenCalledTimes(1);
    });

    it("addPhoto refuses committed media", async () => {
      const { services, canvas, photo, note } = await withNote();
      const m = await photo();
      await services.db.transaction(async (tx) => services.media.commit(tx, [m]));
      await expect(canvas.addPhoto(DAY, m, { x: 0.5, y: 1 })).rejects.toBeInstanceOf(CanvasInvalidError);
      expect(await services.media.info(m)).not.toBeNull();
      expect((await canvas.load(DAY)).items.map((i) => i.id)).toEqual([note.id]);
    });

    it("addGif commits the media and places a 0.45-wide item with the GIF's aspect", async () => {
      const { services, canvas, note, day } = await withNote();
      const m = await importGif(services, 200, 100);
      const added = await canvas.addGif(DAY, m, { x: 0.5, y: 1 });
      expect(await services.db.all("SELECT id FROM media WHERE pending = 1")).toEqual([]);
      expect(added).toMatchObject({ kind: "gif", source: m, entryId: null, w: 0.45, style: {} });
      expect(added.h).toBeCloseTo(0.45 / 2, 9);
      expect(added.z).toBe(Math.max(...day.items.map((i) => i.z)) + 1);
      expect((await canvas.load(DAY)).items.map((i) => i.id).sort()).toEqual([note.id, added.id].sort());
    });

    it("addGif falls back to the default aspect when the header size is 0", async () => {
      const { services, canvas } = await withNote();
      const added = await canvas.addGif(DAY, await importGif(services, 0, 0), { x: 0.5, y: 1 });
      expect(added.h).toBeCloseTo(0.45 * (3 / 4), 9);
    });

    it("addGif refuses committed media", async () => {
      const { services, canvas, note } = await withNote();
      const m = await importGif(services, 200, 100);
      await services.db.transaction(async (tx) => services.media.commit(tx, [m]));
      await expect(canvas.addGif(DAY, m, { x: 0.5, y: 1 })).rejects.toBeInstanceOf(CanvasInvalidError);
      expect(await services.media.info(m)).not.toBeNull();
      expect((await canvas.load(DAY)).items.map((i) => i.id)).toEqual([note.id]);
    });

    it("removeDayItem of a gif removes its media after commit", async () => {
      const { services, canvas } = await withNote();
      const m = await importGif(services, 200, 100);
      const added = await canvas.addGif(DAY, m, { x: 0.5, y: 1 });
      const remove = jest.spyOn(services.media, "remove");
      await canvas.removeDayItem(added.id);
      expect(remove).toHaveBeenCalledWith([m]);
      expect(await services.media.info(m)).toBeNull();
    });

    it("removeDayItem logs a media failure instead of throwing", async () => {
      const { services, canvas, photo } = await withNote();
      const added = await canvas.addPhoto(DAY, await photo(), { x: 0.5, y: 1 });
      jest.spyOn(services.media, "remove").mockRejectedValueOnce(new Error("disk"));
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
      try {
        await canvas.removeDayItem(added.id);
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        warn.mockRestore();
      }
      expect((await canvas.load(DAY)).items.some((i) => i.id === added.id)).toBe(false);
    });

    it("removeDayItem of a text note doesn't touch media", async () => {
      const { services, canvas } = await withNote();
      const remove = jest.spyOn(services.media, "remove");
      const added = await canvas.addText(DAY, "Bye", { x: 0.5, y: 1 });
      await canvas.removeDayItem(added.id);
      expect(remove).not.toHaveBeenCalled();
    });

    it("reportHeight on an untouched frame's note: the next load re-arranges with it", async () => {
      const { canvas, day, note } = await withNote("Hi", 1);
      const frame = day.frames[0];
      const photoItem = day.items.find((i) => i.kind === "photo")!;
      await canvas.reportHeight(note.id, note.h + 0.2);
      const after = await canvas.load(DAY);
      expect(byId(after.items, note.id)).toMatchObject({ h: note.h + 0.2, touched: false });
      expect(after.frames[0].h).toBeCloseTo(frame.h + 0.2, 9);
      expect(byId(after.items, photoItem.id).y).toBeCloseTo(photoItem.y + 0.2, 9);
    });

    it("reportHeight on a touched frame only stores the height", async () => {
      const { canvas, day, note } = await withNote("Hi", 1);
      await canvas.setTransform(note.id, rect(note));
      await canvas.reportHeight(note.id, note.h + 0.2);
      const after = await canvas.load(DAY);
      expect(rect(byId(after.items, note.id))).toEqual(near({ ...rect(note), h: note.h + 0.2 }));
      expect(after.frames).toEqual(day.frames);
      for (const i of day.items) if (i.id !== note.id) expect(byId(after.items, i.id)).toEqual(i);
    });

    it("every mutation notifies once; a reportHeight within 0.002 changes nothing and stays quiet", async () => {
      const { services, canvas, entry, note, photo } = await withNote("Hi", 1);
      const fn = jest.fn();
      canvas.subscribe(fn);
      const once = async (work: () => Promise<unknown>) => {
        fn.mockClear();
        await work();
        expect(fn).toHaveBeenCalledTimes(1);
      };
      await once(() => canvas.setTransform(note.id, rect(note)));
      await once(() => canvas.moveFrame(entry.id, 0, 0.1));
      await once(() => canvas.resizeFrame(entry.id, 0.8, 0.6));
      await once(() => canvas.toFront(note.id));
      await once(() => canvas.toBack(note.id));
      await once(() => canvas.hide(note.id));
      await once(() => canvas.showHidden(entry.id));
      fn.mockClear();
      const text = await canvas.addText(DAY, "Hello", { x: 0.5, y: 1 });
      expect(fn).toHaveBeenCalledTimes(1);
      await once(() => canvas.editText(text.id, "Hello again"));
      await once(() => canvas.reportHeight(text.id, text.h + 0.01));
      await once(() => canvas.removeDayItem(text.id));
      const m = await photo();
      await once(() => canvas.addPhoto(DAY, m, { x: 0.5, y: 1 }));

      const before = await services.db.all("SELECT * FROM journal_canvas_items ORDER BY id");
      fn.mockClear();
      await canvas.reportHeight(note.id, note.h + 0.0015);
      expect(fn).not.toHaveBeenCalled();
      expect(await services.db.all("SELECT * FROM journal_canvas_items ORDER BY id")).toEqual(before);
    });

    it("rejects an unknown id, unknown media or a height that isn't positive", async () => {
      const { services, canvas, note } = await withNote();
      const t = { x: 0, y: 0, w: 0.2, h: 0.2, rotation: 0, font: null };
      await expect(canvas.setTransform("nope", t)).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.moveFrame("nope", 0, 0)).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.resizeFrame("nope", 0.5, 0.5)).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.toFront("nope")).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.hide("nope")).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.editText("nope", "x")).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.removeDayItem("nope")).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.reportHeight("nope", 0.2)).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.addPhoto(DAY, "nope", { x: 0.5, y: 1 })).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.reportHeight(note.id, 0)).rejects.toThrow(CanvasInvalidError);
      await expect(canvas.reportHeight(note.id, NaN)).rejects.toThrow(CanvasInvalidError);
      expect(await services.db.all("SELECT id FROM journal_canvas_items WHERE entry_id IS NULL")).toEqual([]);
    });

    it("mutations and loads run one at a time, so a load never undoes a drag", async () => {
      const { services, canvas, day, note } = await withNote("Hi", 1);
      const photoItem = day.items.find((i) => i.kind === "photo")!;
      // The note was measured taller, so the next load would re-arrange the photo below it.
      await services.db.run("UPDATE journal_canvas_items SET h = ? WHERE id = ?", [note.h + 0.2, note.id]);
      const dragged = { ...rect(photoItem), x: 0.1, y: 0.05 };
      // The drag lands while the load is between reading the rows and writing its plan.
      let drag: Promise<void> | undefined;
      const info = services.media.info.bind(services.media);
      jest.spyOn(services.media, "info").mockImplementation(async (id) => {
        drag ??= canvas.setTransform(photoItem.id, dragged);
        await new Promise((r) => setTimeout(r, 20));
        return info(id);
      });
      await canvas.load(DAY);
      await drag;
      const after = byId((await canvas.load(DAY)).items, photoItem.id);
      expect(rect(after)).toEqual(near(dragged));
      expect(after.touched).toBe(true);
    });
  });
});
