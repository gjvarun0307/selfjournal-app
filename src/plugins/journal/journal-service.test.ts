jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { createCanvasService } from "./canvas/canvas-service";
import { createJournalService, EntryInvalidError, getJournalService } from "./journal-service";

async function setup() {
  const services = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, services);
  await host.start();
  const ctx = host.contextFor("journal");
  let n = 0;
  let t = 1000;
  const service = createJournalService(ctx, (id) => host.entryType(id), {
    now: () => (t += 10),
    randomId: () => `id-${++n}`,
  });
  const photo = async () => (await services.media.importImage("file:///cache/x.jpg")).id;
  return { services, host, ctx, service, photo };
}

describe("JournalService", () => {
  it("create stores fields and photos in order, and commits media", async () => {
    const { services, service, photo } = await setup();
    const a = await photo();
    const b = await photo();
    const e = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "  hi " }, photoIds: [b, a] });
    expect(e.fields.text).toBe("hi");
    expect(e.photoIds).toEqual([b, a]);
    expect((await service.get(e.id))?.photoIds).toEqual([b, a]);
    expect(await services.db.all("SELECT id FROM media WHERE pending = 1")).toHaveLength(0);
  });

  it("emits journal.entryCreated after the row is readable", async () => {
    const { host, service } = await setup();
    const seen: unknown[] = [];
    host.contextFor("journal").bus.on("journal.entryCreated", async ({ entryId }) => {
      seen.push(await service.get(entryId));
    });
    const e = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "x" }, photoIds: [] });
    expect(seen).toHaveLength(1);
    expect((seen[0] as { id: string }).id).toBe(e.id);
  });

  it("rejects unknown types, empty and invalid input", async () => {
    const { service } = await setup();
    await expect(service.create({ day: "2026-05-10", typeId: "nope.x", fields: { text: "x" }, photoIds: [] })).rejects.toBeInstanceOf(EntryInvalidError);
    await expect(service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "  " }, photoIds: [] })).rejects.toBeInstanceOf(EntryInvalidError);
    await expect(service.create({ day: "2026-05-10", typeId: "journal.game", fields: { hours: 2 }, photoIds: [] })).rejects.toBeInstanceOf(EntryInvalidError);
  });

  it("update merges fields, commits new photos and removes dropped media", async () => {
    const { services, service, photo } = await setup();
    const a = await photo();
    const e = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "one", legacy: "x" }, photoIds: [a] });
    const b = await photo();
    const u = await service.update(e.id, { fields: { text: "two" }, photoIds: [b] });
    expect(u.fields).toEqual({ text: "two", legacy: "x" });
    expect(u.photoIds).toEqual([b]);
    expect(u.updatedAt).toBeGreaterThan(e.updatedAt);
    expect(u.createdAt).toBe(e.createdAt);
    expect(await services.media.info(a)).toBeNull();
    expect(await services.media.info(b)).not.toBeNull();
    expect(await services.db.all("SELECT id FROM media WHERE pending = 1")).toHaveLength(0);
  });

  it("update rejects missing ids and results that would be empty", async () => {
    const { service } = await setup();
    await expect(service.update("nope", { fields: { text: "x" }, photoIds: [] })).rejects.toBeInstanceOf(EntryInvalidError);
    const e = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "one" }, photoIds: [] });
    await expect(service.update(e.id, { fields: { text: "" }, photoIds: [] })).rejects.toBeInstanceOf(EntryInvalidError);
  });

  it("remove deletes the entry, photo rows and media only for that entry", async () => {
    const { services, service, photo } = await setup();
    const a = await photo();
    const b = await photo();
    const e1 = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "1" }, photoIds: [a] });
    const e2 = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "2" }, photoIds: [b] });
    await service.remove(e1.id);
    expect(await service.get(e1.id)).toBeNull();
    expect(await services.db.all("SELECT * FROM journal_entry_photos WHERE entry_id = ?", [e1.id])).toEqual([]);
    expect(await services.media.info(a)).toBeNull();
    expect((await service.get(e2.id))?.photoIds).toEqual([b]);
    expect(await services.media.info(b)).not.toBeNull();
    await expect(service.remove(e1.id)).rejects.toBeInstanceOf(EntryInvalidError);
  });

  it("entry delete keeps day items", async () => {
    const { services, host, ctx, service } = await setup();
    const e = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "1" }, photoIds: [] });
    const other = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "2" }, photoIds: [] });
    let n = 0;
    const canvas = createCanvasService(ctx, (id) => host.entryType(id), { randomId: () => `item-${++n}` });
    const { frames } = await canvas.load("2026-05-10");
    const frame = frames.find((f) => f.entryId === e.id)!;
    await services.db.run(
      `INSERT INTO journal_canvas_items (id, day, entry_id, kind, source, body, x, y, w, h, z, created_at, updated_at)
       VALUES ('day-1', '2026-05-10', NULL, 'text', NULL, 'hello', ?, ?, 0.3, 0.1, 99, 1, 1)`,
      [frame.x + 0.1, frame.y + 0.05],
    );
    await service.remove(e.id);
    expect(await services.db.all("SELECT * FROM journal_frames WHERE entry_id = ?", [e.id])).toEqual([]);
    expect(await services.db.all("SELECT * FROM journal_canvas_items WHERE entry_id = ?", [e.id])).toEqual([]);
    expect(await services.db.all("SELECT * FROM journal_frames WHERE entry_id = ?", [other.id])).toHaveLength(1);
    expect(await services.db.all("SELECT * FROM journal_canvas_items WHERE entry_id = ?", [other.id])).toHaveLength(1);
    expect(await services.db.all("SELECT x, y FROM journal_canvas_items WHERE id = 'day-1'")).toEqual([
      { x: frame.x + 0.1, y: frame.y + 0.05 },
    ]);
  });

  it("a failed media cleanup after commit still notifies and resolves", async () => {
    const { ctx, service, photo } = await setup();
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const mediaRemove = jest.spyOn(ctx.media, "remove").mockRejectedValue(new Error("disk gone"));
    const a = await photo();
    const b = await photo();
    const e = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "x" }, photoIds: [a, b] });
    const listener = jest.fn();
    service.subscribe(listener);

    await expect(service.update(e.id, { fields: {}, photoIds: [a] })).resolves.toMatchObject({ photoIds: [a] });
    expect(listener).toHaveBeenCalledTimes(1);
    await expect(service.remove(e.id)).resolves.toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(await service.get(e.id)).toBeNull();
    expect(mediaRemove).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(2);
    mediaRemove.mockRestore();
    warn.mockRestore();
  });

  it("listDay returns that day's entries in creation order", async () => {
    const { service } = await setup();
    const a = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "a" }, photoIds: [] });
    await service.create({ day: "2026-05-11", typeId: "journal.day", fields: { text: "other" }, photoIds: [] });
    const b = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "b" }, photoIds: [] });
    expect((await service.listDay("2026-05-10")).map((e) => e.id)).toEqual([a.id, b.id]);
  });

  it("subscribe fires once per change and can unsubscribe", async () => {
    const { service } = await setup();
    const fn = jest.fn();
    const off = service.subscribe(fn);
    const e = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "a" }, photoIds: [] });
    expect(fn).toHaveBeenCalledTimes(1);
    await service.update(e.id, { fields: { text: "b" }, photoIds: [] });
    expect(fn).toHaveBeenCalledTimes(2);
    await service.remove(e.id);
    expect(fn).toHaveBeenCalledTimes(3);
    off();
    await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "c" }, photoIds: [] });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  describe("links", () => {
    const piano = { pluginId: "habits", refId: "h1", label: "Piano", emoji: "🎹" };

    it("create stores links, get returns them and journal.entryCreated carries them", async () => {
      const { ctx, service } = await setup();
      const seen: unknown[] = [];
      ctx.bus.on("journal.entryCreated", (p) => {
        seen.push(p);
      });
      const e = await service.create({ day: "2026-05-10", typeId: "habits.win", fields: { habit: "Piano" }, photoIds: [], links: [piano] });
      expect(e.links).toEqual([piano]);
      expect((await service.get(e.id))?.links).toEqual([piano]);
      expect((await service.listDay("2026-05-10"))[0].links).toEqual([piano]);
      expect(seen).toEqual([{ entryId: e.id, typeId: "habits.win", day: "2026-05-10", links: [piano] }]);
    });

    it("an entry without links has an empty list", async () => {
      const { ctx, service } = await setup();
      const seen: { links: unknown }[] = [];
      ctx.bus.on("journal.entryCreated", (p) => {
        seen.push(p);
      });
      const e = await service.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "x" }, photoIds: [] });
      expect(e.links).toEqual([]);
      expect((await service.get(e.id))?.links).toEqual([]);
      expect(seen[0].links).toEqual([]);
    });

    it("update keeps the entry's links", async () => {
      const { service } = await setup();
      const e = await service.create({ day: "2026-05-10", typeId: "habits.win", fields: { habit: "Piano" }, photoIds: [], links: [piano] });
      const u = await service.update(e.id, { fields: { note: "went well" }, photoIds: [] });
      expect(u.links).toEqual([piano]);
      expect((await service.get(e.id))?.links).toEqual([piano]);
    });

    it("remove emits journal.entryDeleted with the links after the delete commits", async () => {
      const { services, ctx, service } = await setup();
      const e = await service.create({ day: "2026-05-10", typeId: "habits.win", fields: { habit: "Piano" }, photoIds: [], links: [piano] });
      const seen: unknown[] = [];
      ctx.bus.on("journal.entryDeleted", async (p) => {
        // Uses the outer db: would deadlock if this ran inside the transaction.
        const rows = await services.db.all("SELECT * FROM journal_entries WHERE id = ?", [p.entryId]);
        const links = await services.db.all("SELECT * FROM journal_entry_links WHERE entry_id = ?", [p.entryId]);
        seen.push({ p, rows: rows.length, links: links.length });
      });
      await service.remove(e.id);
      expect(seen).toEqual([{ p: { entryId: e.id, day: "2026-05-10", links: [piano] }, rows: 0, links: 0 }]);
    });

    it("relabelLinks updates every matching link and notifies listeners once", async () => {
      const { service } = await setup();
      const a = await service.create({ day: "2026-05-10", typeId: "habits.win", fields: { habit: "Piano" }, photoIds: [], links: [piano] });
      const b = await service.create({ day: "2026-05-11", typeId: "habits.win", fields: { habit: "Piano" }, photoIds: [], links: [piano] });
      const other = { pluginId: "habits", refId: "h2", label: "Run", emoji: "🏃" };
      const c = await service.create({ day: "2026-05-11", typeId: "habits.win", fields: { habit: "Run" }, photoIds: [], links: [other] });
      const fn = jest.fn();
      service.subscribe(fn);
      await service.relabelLinks({ pluginId: "habits", refId: "h1", label: "Keys", emoji: "🎼" });
      const keys = { pluginId: "habits", refId: "h1", label: "Keys", emoji: "🎼" };
      expect((await service.get(a.id))?.links).toEqual([keys]);
      expect((await service.get(b.id))?.links).toEqual([keys]);
      expect((await service.get(c.id))?.links).toEqual([other]);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("Journal's activate handles entryLink.labelChanged: rows relabelled, shared service listeners hear", async () => {
      const { host, ctx } = await setup();
      const shared = getJournalService(ctx, (id) => host.entryType(id));
      const e = await shared.create({ day: "2026-05-10", typeId: "habits.win", fields: { habit: "Piano" }, photoIds: [], links: [piano] });
      const fn = jest.fn();
      shared.subscribe(fn);
      await host.contextFor("habits").bus.emit("entryLink.labelChanged", { pluginId: "habits", refId: "h1", label: "Keys", emoji: "🎼" });
      expect((await shared.get(e.id))?.links).toEqual([{ pluginId: "habits", refId: "h1", label: "Keys", emoji: "🎼" }]);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("with Journal off, entryLink.labelChanged changes nothing", async () => {
      const { host, service } = await setup();
      const e = await service.create({ day: "2026-05-10", typeId: "habits.win", fields: { habit: "Piano" }, photoIds: [], links: [piano] });
      await host.setEnabled("journal", false);
      await host.contextFor("habits").bus.emit("entryLink.labelChanged", { pluginId: "habits", refId: "h1", label: "Keys", emoji: "🎼" });
      expect((await service.get(e.id))?.links).toEqual([piano]);
    });
  });

  it("default ids work and getJournalService memoizes per context", async () => {
    const { ctx, host } = await setup();
    const s1 = getJournalService(ctx, (id) => host.entryType(id));
    expect(getJournalService(ctx, (id) => host.entryType(id))).toBe(s1);
    const e = await s1.create({ day: "2026-05-10", typeId: "journal.day", fields: { text: "a" }, photoIds: [] });
    expect(e.id).toBe("11111111-2222-3333-4444-555555555555"); // default id comes from expo-crypto (native module is mocked)
  });
});
