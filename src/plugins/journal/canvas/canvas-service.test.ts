jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { createJournalService } from "../journal-service";
import { createCanvasService, getCanvasService } from "./canvas-service";
import { contentBottom, pageHeight } from "./geometry";

const DAY = "2026-05-10";

async function setup() {
  const services = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, services);
  await host.start();
  const ctx = host.contextFor("journal");
  const lookup = (id: string) => host.entryType(id);
  let n = 0;
  let t = 1000;
  const now = () => (t += 10);
  const journal = createJournalService(ctx, lookup, { now, randomId: () => `e-${++n}` });
  const canvas = createCanvasService(ctx, lookup, { now, randomId: () => `c-${++n}` });
  const photo = async () => (await services.media.importImage("file:///cache/x.jpg")).id;
  return { services, host, ctx, lookup, journal, canvas, photo };
}

const stamps = (db: { all<T>(sql: string): Promise<T[]> }) =>
  Promise.all([
    db.all<unknown>("SELECT id, updated_at FROM journal_canvas_items ORDER BY id"),
    db.all<unknown>("SELECT * FROM journal_frames ORDER BY entry_id"),
  ]);

describe("CanvasService", () => {
  it("load reconciles a day: frames, items by z, entries by id and the page height", async () => {
    const { services, journal, canvas, photo } = await setup();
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
});
