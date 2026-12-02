jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import { PluginHost } from "@/core/plugins/host";
import { validateRewards } from "@/core/rewards/validate";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { createJournalService } from "./journal-service";
import { journalRewards } from "./rewards";

async function setup(at: () => number = () => Date.now()) {
  const services = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, services);
  await host.start();
  const ctx = host.contextFor("journal");
  let n = 0;
  const service = createJournalService(ctx, (id) => host.entryType(id), { now: at, randomId: () => `id-${++n}` });
  const add = (day: string) =>
    service.create({ day, typeId: "journal.day", fields: { text: "x" }, photoIds: [] });
  return { services, host, ctx, service, add };
}

describe("journalRewards", () => {
  it("validates and lists the agreed ids", () => {
    expect(() => validateRewards("journal", journalRewards)).not.toThrow();
    expect(journalRewards.achievements.map((a) => a.id)).toEqual([
      "journal.first-page",
      "journal.ten-pages",
      "journal.picture-this",
      "journal.week-of-pages",
      "journal.fifty-days",
      "journal.hundred-days",
      "journal.night-owl",
    ]);
    expect(journalRewards.xp.map((r) => r.id)).toEqual(["journal.entry"]);
    expect(journalRewards.recheckOn).toEqual(["journal.entryUpdated"]);
    expect(journalRewards.platinum?.icon).toBe("📖");
  });

  it("bestWeekDays is 7 for a full Monday to Sunday week", async () => {
    const { ctx, add } = await setup();
    for (const d of ["09", "10", "11", "12", "13", "14", "15"]) await add(`2026-11-${d}`);
    expect((await journalRewards.measure(ctx)).bestWeekDays).toBe(7);
  });

  it("bestWeekDays takes the best week, not the run across weeks", async () => {
    const { ctx, add } = await setup();
    for (const d of ["09", "10", "11", "12", "13"]) await add(`2026-11-${d}`);
    for (const d of ["16", "17", "18"]) await add(`2026-11-${d}`);
    const m = await journalRewards.measure(ctx);
    expect(m.bestWeekDays).toBe(5);
    expect(m.daysWithEntry).toBe(8);
    expect(m.entries).toBe(8);
  });

  it("counts several entries on one day once in daysWithEntry", async () => {
    const { ctx, add } = await setup();
    await add("2026-11-09");
    await add("2026-11-09");
    const m = await journalRewards.measure(ctx);
    expect(m.entries).toBe(2);
    expect(m.daysWithEntry).toBe(1);
    expect(m.bestWeekDays).toBe(1);
  });

  it("nightEntries counts local hours 0 to 3 only", async () => {
    let t = new Date(2026, 10, 10, 2, 30).getTime();
    const { ctx, add } = await setup(() => t);
    await add("2026-11-10");
    expect((await journalRewards.measure(ctx)).nightEntries).toBe(1);
    t = new Date(2026, 10, 10, 4, 0).getTime();
    await add("2026-11-10");
    expect((await journalRewards.measure(ctx)).nightEntries).toBe(1);
  });

  it("a photo added on edit counts, and entryUpdated is emitted once after commit", async () => {
    const { services, host, ctx, service, add } = await setup();
    const e = await add("2026-11-10");
    expect((await journalRewards.measure(ctx)).entriesWithPhoto).toBe(0);
    const seen: unknown[] = [];
    let photosAtEmit = -1;
    host.contextFor("journal").bus.on("journal.entryUpdated", async (p) => {
      seen.push(p);
      photosAtEmit = (await journalRewards.measure(ctx)).entriesWithPhoto;
    });
    const photo = (await services.media.importImage("file:///cache/x.jpg")).id;
    await service.update(e.id, { fields: { text: "y" }, photoIds: [photo] });
    expect(seen).toEqual([{ entryId: e.id, day: "2026-11-10" }]);
    expect(photosAtEmit).toBe(1);
  });
});
