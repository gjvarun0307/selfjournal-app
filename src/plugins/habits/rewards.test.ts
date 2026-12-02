jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import { dayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { validateRewards } from "@/core/rewards/validate";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { gamificationSettled } from "@/plugins/gamification/gamification-service";
import { createHabitsService, getHabitsService } from "./habits-service";
import { habitsRewards } from "./rewards";
import type { HabitInput } from "./types";

const input: HabitInput = {
  name: "Piano",
  emoji: "🎹",
  tint: "sage",
  frequency: { kind: "daily" },
  timeOfDay: "any",
  tinyVersion: null,
  why: null,
  startedOn: "2026-11-01",
  reminderTimes: [],
};

async function setup(now: () => number) {
  const services = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, services);
  await host.start();
  const ctx = host.contextFor("habits");
  let n = 0;
  const svc = createHabitsService(ctx, { now, randomId: () => `h-${++n}` });
  return { services, host, ctx, svc };
}

describe("habitsRewards", () => {
  it("validates and lists the agreed ids", () => {
    expect(() => validateRewards("habits", habitsRewards)).not.toThrow();
    expect(habitsRewards.achievements.map((a) => a.id)).toEqual([
      "habits.something-to-grow",
      "habits.first-tick",
      "habits.late",
      "habits.fifty-ticks",
      "habits.thirty-days",
      "habits.two-fifty",
    ]);
    expect(habitsRewards.xp.map((r) => r.id)).toEqual(["habits.done", "habits.week"]);
    expect(habitsRewards.recheckOn).toEqual(["habit.created"]);
    expect(habitsRewards.platinum?.icon).toBe("🌳");
  });

  it("counts ticks, late ticks and days with a tick", async () => {
    const at = new Date(2026, 10, 13, 9, 0).getTime();
    const { ctx, svc } = await setup(() => at);
    const h = await svc.create(input);
    await svc.check(h.id, "2026-11-13");
    await svc.check(h.id, "2026-11-12");
    const m = await habitsRewards.measure(ctx);
    expect(m).toEqual({ habits: 1, ticks: 2, daysWithTick: 2, lateTicks: 1 });
  });

  it("two habits on one day count two ticks and one day", async () => {
    const at = new Date(2026, 10, 13, 9, 0).getTime();
    const { ctx, svc } = await setup(() => at);
    const a = await svc.create(input);
    const b = await svc.create({ ...input, name: "Run" });
    await svc.check(a.id, "2026-11-13");
    await svc.check(b.id, "2026-11-13");
    const m = await habitsRewards.measure(ctx);
    expect(m.ticks).toBe(2);
    expect(m.daysWithTick).toBe(1);
    expect(m.habits).toBe(2);
  });

  it("an archived habit still counts", async () => {
    const at = new Date(2026, 10, 13, 9, 0).getTime();
    const { ctx, svc } = await setup(() => at);
    const h = await svc.create(input);
    await svc.check(h.id, "2026-11-13");
    await svc.setArchived(h.id, true);
    const m = await habitsRewards.measure(ctx);
    expect(m.habits).toBe(1);
    expect(m.ticks).toBe(1);
  });

  it("a Habits tick reaches Gamification's award log", async () => {
    const { services, host } = await setup(() => Date.now());
    const svc = getHabitsService(host.contextFor("habits"));
    const h = await svc.create(input);
    const today = dayKey(new Date());
    await svc.check(h.id, today);
    await gamificationSettled();
    const rows = await services.db.all<{ key: string }>("SELECT key FROM gamification_awards");
    expect(rows.map((r) => r.key)).toContain(`xp:habits.done:${h.id}:${today}`);
  });
});
