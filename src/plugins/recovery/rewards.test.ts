jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import type { DayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { validateRewards } from "@/core/rewards/validate";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { gamificationSettled } from "@/plugins/gamification/gamification-service";

import { createRecoveryService, getRecoveryService } from "./recovery-service";
import { measureRecovery, recoveryRewards } from "./rewards";
import type { BehaviourInput } from "./types";

const TODAY: DayKey = "2026-12-01";

beforeEach(() => {
  // Only Date is faked, so promises and the DB run normally.
  jest.useFakeTimers({
    now: new Date(2026, 11, 1, 12, 0),
    doNotFake: [
      "hrtime", "nextTick", "performance", "queueMicrotask", "requestAnimationFrame", "cancelAnimationFrame",
      "requestIdleCallback", "cancelIdleCallback", "setImmediate", "clearImmediate", "setInterval",
      "clearInterval", "setTimeout", "clearTimeout",
    ],
  });
});

afterEach(() => {
  jest.useRealTimers();
});

const input = (startedOn: DayKey, name = "Alcohol"): BehaviourInput => ({
  name,
  emoji: "🍷",
  startedOn,
  history: null,
  wins: [],
});

async function setup() {
  const services = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, services, { onError: jest.fn() });
  await host.start();
  const ctx = host.contextFor("recovery");
  let n = 0;
  const svc = createRecoveryService(ctx, { randomId: () => `r-${++n}` });
  return { services, host, ctx, svc };
}

describe("recoveryRewards", () => {
  it("validates and lists the agreed ids", () => {
    expect(() => validateRewards("recovery", recoveryRewards)).not.toThrow();
    expect(recoveryRewards.achievements.map((a) => a.id)).toEqual([
      "recovery.first-step",
      "recovery.one-week",
      "recovery.thirty-days",
      "recovery.ninety-days",
      "recovery.one-year",
      "recovery.kept-going",
    ]);
    expect(recoveryRewards.xp.map((r) => [r.id, r.xp])).toEqual([
      ["recovery.clean", 10],
      ["recovery.milestone", 50],
    ]);
    expect(recoveryRewards.recheckOn).toEqual(["recovery.created", "recovery.slip", "recovery.slipRemoved"]);
    expect(recoveryRewards.platinum?.icon).toBe("🛤️");
    const visible = recoveryRewards.achievements.filter((a) => !a.hidden);
    for (const a of visible) expect(`${a.title} ${a.description}`.toLowerCase()).not.toContain("slip");
  });

  it("counts days in recovery like the card", async () => {
    const { ctx, svc } = await setup();
    await svc.create(input("2026-10-19"));
    expect((await measureRecovery(ctx, TODAY)).daysInRecovery).toBe(44);
  });

  it("an archived behaviour does not count; the max of the active ones does", async () => {
    const { ctx, svc } = await setup();
    const old = await svc.create(input("2026-10-19", "Old"));
    await svc.setArchived(old.id, true);
    const m0 = await measureRecovery(ctx, TODAY);
    expect(m0.daysInRecovery).toBe(0);
    expect(m0.behaviours).toBe(1);
    await svc.create(input("2026-11-30", "New"));
    expect((await measureRecovery(ctx, TODAY)).daysInRecovery).toBe(2);
    expect((await measureRecovery(ctx, TODAY)).behaviours).toBe(2);
  });

  it("a behaviour starting after today counts for nothing yet", async () => {
    const { ctx, svc } = await setup();
    const ts = Date.now();
    await ctx.db.run(
      `INSERT INTO recovery_behaviours (id, name, emoji, started_on, history_always, position, created_on, created_at, updated_at)
       VALUES ('future', 'Later', '🍷', '2026-12-05', 0, 0, '2026-12-01', ?, ?)`,
      [ts, ts],
    );
    expect((await measureRecovery(ctx, TODAY)).daysInRecovery).toBe(0);
  });

  describe("kept going", () => {
    it("a slip followed by a finished day without one counts", async () => {
      const { ctx, svc } = await setup();
      const b = await svc.create(input("2026-11-01"));
      await svc.logSlip(b.id, "2026-11-29");
      expect((await measureRecovery(ctx, TODAY)).keptGoing).toBe(1);
    });

    it("a slip followed by another slip does not, and the last one is not finished yet", async () => {
      const { ctx, svc } = await setup();
      const b = await svc.create(input("2026-11-01"));
      await svc.logSlip(b.id, "2026-11-29");
      await svc.logSlip(b.id, "2026-11-30");
      expect((await measureRecovery(ctx, TODAY)).keptGoing).toBe(0);
    });

    it("a slip on yesterday only does not", async () => {
      const { ctx, svc } = await setup();
      const b = await svc.create(input("2026-11-01"));
      await svc.logSlip(b.id, "2026-11-30");
      expect((await measureRecovery(ctx, TODAY)).keptGoing).toBe(0);
    });

    it("an archived behaviour's slips do not count", async () => {
      const { ctx, svc } = await setup();
      const b = await svc.create(input("2026-11-01"));
      await svc.logSlip(b.id, "2026-11-20");
      await svc.setArchived(b.id, true);
      expect((await measureRecovery(ctx, TODAY)).keptGoing).toBe(0);
    });
  });

  it("a backdated behaviour unlocks the first three trophies on creation", async () => {
    const { services, svc } = await setup();
    await svc.create(input("2026-10-19"));
    await gamificationSettled();
    const rows = await services.db.all<{ key: string }>(
      "SELECT key FROM gamification_awards WHERE kind = 'unlock'",
    );
    const keys = rows.map((r) => r.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "unlock:recovery.first-step",
        "unlock:recovery.one-week",
        "unlock:recovery.thirty-days",
      ]),
    );
    expect(keys).not.toContain("unlock:recovery.ninety-days");
  });

  it("a clean day re-sent after a slip is removed adds no XP row", async () => {
    const { services, svc } = await setup();
    jest.setSystemTime(new Date(2026, 10, 20, 12, 0));
    const b = await svc.create(input("2026-11-01"));
    jest.setSystemTime(new Date(2026, 11, 1, 12, 0));
    await svc.catchUp();
    await gamificationSettled();
    const key = `xp:recovery.clean:${b.id}:2026-11-25`;
    const rows = async (where = "rule_id = 'recovery.clean'", params: string[] = []) =>
      (await services.db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM gamification_awards WHERE ${where}`, params))!.n;
    expect(await rows("key = ?", [key])).toBe(1);
    const before = await rows();
    const resent: string[] = [];
    services.bus.on("recovery.cleanDay", ({ behaviourId, day }) => {
      resent.push(`${behaviourId}:${day}`);
    });
    await svc.logSlip(b.id, "2026-11-25");
    await svc.removeSlip(b.id, "2026-11-25");
    expect(resent).toContain(`${b.id}:2026-11-25`);
    await gamificationSettled();
    expect(await rows("key = ?", [key])).toBe(1);
    expect(await rows()).toBe(before);
  });
});
