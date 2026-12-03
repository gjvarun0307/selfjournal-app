import type { DayKey } from "@/core/days/days";
import type { AppEvents } from "@/core/events/types";
import { PluginHost } from "@/core/plugins/host";
import type { PluginDefinition } from "@/core/plugins/types";
import { xpRule } from "@/core/rewards/types";
import { createTestServices } from "@/core/test-services";

import { createGamificationService, gamificationSettled, getGamificationService } from "./gamification-service";
import { gamificationPlugin } from "./index";

declare module "@/core/events/types" {
  interface AppEvents {
    "test.done": { id: string; day: DayKey };
    "test.capped": { id: string; day: DayKey };
    "test.clean": { id: string; day: DayKey };
  }
}

beforeEach(() => {
  // Only Date is faked, so promises and the DB run normally. Today is 2026-12-01.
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
  jest.restoreAllMocks();
});

/** A plugin shaped like the real ones: three rules, two counted trophies and a hidden one, a mutable measure. */
function fakePlugin(
  id: string,
  name: string,
  measure: () => Promise<Record<string, number>>,
  quiet?: boolean,
): PluginDefinition {
  return {
    id,
    name,
    description: name,
    icon: "x",
    rewards: {
      xp: [
        xpRule({ id: `${id}.done`, event: "test.done", xp: 10, key: (p) => p.id, day: (p) => p.day, pastDays: 7 }),
        xpRule({ id: `${id}.capped`, event: "test.capped", xp: 10, key: (p) => p.id, day: (p) => p.day, dailyCap: 3 }),
        xpRule({ id: `${id}.clean`, event: "test.clean", xp: 10, key: (p) => p.id, day: (p) => p.day }),
      ],
      achievements: [
        { id: `${id}.one`, title: "One", description: "Do it once.", icon: "🥉", tier: "bronze", measure: "count", target: 1 },
        { id: `${id}.ten`, title: "Ten", description: "Do it ten times.", icon: "🥈", tier: "silver", measure: "count", target: 10 },
        {
          id: `${id}.secret`, title: "Secret", description: "A surprise.", icon: "🦉", tier: "bronze",
          hidden: true, measure: "secret", target: 1,
        },
      ],
      measure: () => measure(),
      quiet,
    },
  };
}

async function setup(opts: { withG?: boolean; quiet?: boolean } = {}) {
  const services = createTestServices();
  let counts: Record<string, number> = { count: 0 };
  const measureF = jest.fn(async () => ({ ...counts }));
  const plugins = [fakePlugin("f", "Fake", measureF, opts.quiet)];
  if (opts.withG) {
    plugins.push(
      fakePlugin("g", "Broken", async () => {
        throw new Error("disk full");
      }),
    );
  }
  plugins.push(gamificationPlugin);
  const host = new PluginHost(plugins, services, { onError: jest.fn() });
  await host.start();
  await gamificationSettled();
  const svc = getGamificationService(host.contextFor("gamification"));
  const events: { type: string; payload: unknown }[] = [];
  for (const type of ["gamification.unlocked", "gamification.levelUp"] as const) {
    services.bus.on(type, (payload) => {
      events.push({ type, payload });
    });
  }
  const emit = async <K extends keyof AppEvents>(type: K, payload: AppEvents[K]) => {
    await host.contextFor("f").bus.emit(type, payload);
    await gamificationSettled();
  };
  const rows = () =>
    services.db.all<{ key: string; kind: string; plugin_id: string; rule_id: string; xp: number; day: string }>(
      "SELECT key, kind, plugin_id, rule_id, xp, day FROM gamification_awards ORDER BY rowid",
    );
  const setCounts = (c: Record<string, number>) => {
    counts = c;
  };
  return { services, host, svc, events, emit, rows, setCounts, measureF };
}

describe("award", () => {
  it("the same action twice earns once", async () => {
    const { svc, emit, rows } = await setup();
    await emit("test.done", { id: "a", day: "2026-12-01" });
    const xp = (await svc.summary()).xp;
    expect(xp).toBe(10);
    await emit("test.done", { id: "a", day: "2026-12-01" });
    expect(await rows()).toEqual([
      { key: "xp:f.done:a", kind: "xp", plugin_id: "f", rule_id: "f.done", xp: 10, day: "2026-12-01" },
    ]);
    expect((await svc.summary()).xp).toBe(xp);
  });

  it("earns within the 7-day window only; rules without a window always earn", async () => {
    const { svc, emit, rows } = await setup();
    await emit("test.done", { id: "six-back", day: "2026-11-25" });
    expect((await svc.summary()).xp).toBe(10);
    await emit("test.done", { id: "seven-back", day: "2026-11-24" });
    expect((await svc.summary()).xp).toBe(10);
    await emit("test.clean", { id: "long-ago", day: "2026-11-01" });
    expect((await svc.summary()).xp).toBe(20);
    expect((await rows()).map((r) => r.key)).toEqual(["xp:f.done:six-back", "xp:f.clean:long-ago"]);
  });

  it("stops at the daily cap per day", async () => {
    const { svc, emit } = await setup();
    for (const id of ["a", "b", "c", "d"]) await emit("test.capped", { id, day: "2026-12-01" });
    expect((await svc.summary()).xp).toBe(30);
    await emit("test.capped", { id: "e", day: "2026-11-30" });
    expect((await svc.summary()).xp).toBe(40);
  });

  it("a level crossed gives one levelUp event and one level celebration", async () => {
    const { svc, emit, events } = await setup();
    for (const id of ["a", "b", "c", "d", "e"]) await emit("test.clean", { id, day: "2026-12-01" });
    expect(await svc.summary()).toEqual({ xp: 50, level: 2, floor: 50, next: 150 });
    expect(events).toEqual([{ type: "gamification.levelUp", payload: { level: 2 } }]);
    expect(svc.takeCelebrations()).toEqual([{ kind: "level", level: 2 }]);
  });

  it("notifies subscribers after an award", async () => {
    const { svc, emit } = await setup();
    const listener = jest.fn();
    const off = svc.subscribe(listener);
    await emit("test.done", { id: "a", day: "2026-12-01" });
    expect(listener).toHaveBeenCalled();
    off();
  });

  it("uses the injected day", async () => {
    const { host, rows } = await setup();
    const svc = createGamificationService(host.contextFor("gamification"), { today: () => "2026-11-30" });
    // No `day` on the rule, so the award belongs to the service's today.
    await svc.award({ id: "f.extra", event: "test.clean", xp: 10, key: () => "x" }, "f", { id: "x" });
    expect((await rows()).map((r) => r.day)).toEqual(["2026-11-30"]);
  });
});

describe("check", () => {
  it("unlocks from the measure, emits after commit, and progress never falls", async () => {
    const { services, svc, events, setCounts, rows } = await setup();
    const seen: unknown[] = [];
    services.bus.on("gamification.unlocked", async (p) => {
      // Reading through the outer db would deadlock if this ran inside the transaction.
      seen.push(await services.db.first("SELECT key FROM gamification_awards WHERE rule_id = ?", [p.achievementId]));
    });
    setCounts({ count: 1 });
    await svc.check();
    expect(await rows()).toContainEqual({
      key: "unlock:f.one", kind: "unlock", plugin_id: "f", rule_id: "f.one", xp: 20, day: "2026-12-01",
    });
    expect(events).toEqual([
      { type: "gamification.unlocked", payload: { achievementId: "f.one", pluginId: "f", tier: "bronze", day: "2026-12-01" } },
    ]);
    expect(seen).toEqual([{ key: "unlock:f.one" }]);

    setCounts({ count: 0 });
    await svc.check();
    const group = (await svc.trophyCase()).find((g) => g.pluginId === "f")!;
    expect(group.trophies.find((t) => t.id === "f.one")!.unlocked).not.toBeNull();
    expect(group.trophies.find((t) => t.id === "f.ten")!.progress).toEqual({ best: 1, target: 10 });
    expect((await svc.unlocks()).map((u) => u.achievementId)).toEqual(["f.one"]);
  });

  it("unlocks platinum once every non-hidden trophy is earned", async () => {
    const { svc, setCounts, rows } = await setup();
    setCounts({ count: 10 });
    await svc.check();
    const unlocks = (await rows()).filter((r) => r.kind === "unlock");
    expect(unlocks.map((r) => [r.rule_id, r.xp])).toEqual([
      ["f.one", 20],
      ["f.ten", 50],
      ["f.platinum", 300],
    ]);
    const u = (await svc.unlocks()).find((x) => x.achievementId === "f.platinum")!;
    expect(u).toMatchObject({ pluginId: "f", title: "Fake platinum", tier: "platinum", icon: "🏆" });
    const group = (await svc.trophyCase()).find((g) => g.pluginId === "f")!;
    expect(group.trophies[0]).toMatchObject({ id: "f.platinum", description: "Every trophy in Fake." });
    expect(group).toMatchObject({ earned: 3, total: 4, hiddenLocked: 1 });
  });

  it("off then on: nothing for events while off, history unlocks on return, celebrations buffered once", async () => {
    const { host, svc, emit, rows, setCounts } = await setup();
    await host.setEnabled("gamification", false);
    await emit("test.done", { id: "while-off", day: "2026-12-01" });
    expect(await rows()).toEqual([]);
    setCounts({ count: 10 });
    await host.setEnabled("gamification", true);
    await gamificationSettled();
    expect((await rows()).map((r) => r.key)).toEqual(["unlock:f.one", "unlock:f.ten", "unlock:f.platinum"]);
    expect((await svc.summary()).xp).toBe(370);
    const taken = svc.takeCelebrations();
    expect(taken.filter((c) => c.kind === "unlock").map((c) => (c.kind === "unlock" ? c.achievementId : ""))).toEqual([
      "f.one", "f.ten", "f.platinum",
    ]);
    expect(taken).toContainEqual({ kind: "level", level: 4 });
    expect(svc.takeCelebrations()).toEqual([]);
  });

  it("a quiet source's trophies unlock and emit, but never as a banner", async () => {
    const { svc, events, setCounts, rows } = await setup({ quiet: true });
    setCounts({ count: 10 });
    await svc.check();
    expect((await rows()).filter((r) => r.kind === "unlock").map((r) => r.rule_id)).toEqual([
      "f.one", "f.ten", "f.platinum",
    ]);
    expect(events.filter((e) => e.type === "gamification.unlocked")).toHaveLength(3);
    expect(svc.takeCelebrations().filter((c) => c.kind === "unlock")).toEqual([]);
  });

  it("one plugin's measure failing never stops another's", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const { svc, setCounts, rows } = await setup({ withG: true });
    setCounts({ count: 1 });
    await svc.check();
    const unlocks = (await rows()).filter((r) => r.kind === "unlock");
    expect(unlocks.map((r) => r.rule_id)).toEqual(["f.one"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("[Gamification]"), expect.any(Error));
  });

  it("a turned-off source isn't measured; its earned trophies stay and locked ones are left out", async () => {
    const { host, svc, setCounts, measureF } = await setup();
    setCounts({ count: 1 });
    await svc.check();
    await host.setEnabled("f", false);
    await gamificationSettled();
    measureF.mockClear();
    await svc.check();
    expect(measureF).not.toHaveBeenCalled();
    const group = (await svc.trophyCase()).find((g) => g.pluginId === "f")!;
    expect(group.enabled).toBe(false);
    expect(group.trophies.map((t) => t.id)).toEqual(["f.one"]);
    expect(group.earned).toBe(1);
  });

  it("a turned-off plugin with nothing earned has no group", async () => {
    const { host, svc } = await setup();
    await host.setEnabled("f", false);
    await gamificationSettled();
    expect((await svc.trophyCase()).map((g) => g.pluginId)).not.toContain("f");
  });

  it("the first check runs once start has enabled plugins listed after Gamification", async () => {
    const services = createTestServices();
    const host = new PluginHost(
      [gamificationPlugin, fakePlugin("f", "Fake", async () => ({ count: 1 }))],
      services,
      { onError: jest.fn() },
    );
    await host.start();
    await gamificationSettled();
    const keys = await services.db.all<{ key: string }>("SELECT key FROM gamification_awards");
    expect(keys.map((r) => r.key)).toContain("unlock:f.one");
  });

  it("a burst of awards shares one check", async () => {
    const { host, measureF, rows } = await setup();
    measureF.mockClear();
    const f = host.contextFor("f");
    await Promise.all(["a", "b", "c", "d", "e"].map((id) => f.bus.emit("test.clean", { id, day: "2026-12-01" })));
    await gamificationSettled();
    expect((await rows()).filter((r) => r.kind === "xp")).toHaveLength(5);
    expect(measureF).toHaveBeenCalledTimes(1);
  });

  it("award resolves after the check it queued", async () => {
    const { host, svc, setCounts, rows } = await setup();
    setCounts({ count: 1 });
    const rule = host.contextFor("gamification").plugins.rewardSources().find((s) => s.pluginId === "f")!.rewards.xp[2];
    await svc.award(rule, "f", { id: "a", day: "2026-12-01" });
    expect((await rows()).map((r) => r.key)).toContain("unlock:f.one");
  });

  it("an award made while a check is running gets a check of its own", async () => {
    const { host, svc, measureF, setCounts, rows } = await setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    measureF.mockClear();
    measureF.mockImplementationOnce(async () => {
      await gate;
      return { count: 0 };
    });
    void svc.check();
    while (measureF.mock.calls.length === 0) await new Promise((r) => setTimeout(r, 1));
    setCounts({ count: 1 });
    await host.contextFor("f").bus.emit("test.clean", { id: "a", day: "2026-12-01" });
    release();
    await gamificationSettled();
    expect(measureF).toHaveBeenCalledTimes(2);
    expect((await rows()).map((r) => r.key)).toContain("unlock:f.one");
  });

  it("keeps an unlock whose achievement no longer exists, under its stored title", async () => {
    const { services, svc } = await setup();
    await services.db.run(
      `INSERT INTO gamification_awards (key, kind, plugin_id, rule_id, xp, day, title, tier, icon, created_at)
       VALUES ('unlock:f.old', 'unlock', 'f', 'f.old', 20, '2026-11-01', 'Old trophy', 'bronze', '📜', 1)`,
    );
    const group = (await svc.trophyCase()).find((g) => g.pluginId === "f")!;
    const old = group.trophies.find((t) => t.id === "f.old")!;
    expect(old).toMatchObject({ title: "Old trophy", tier: "bronze", icon: "📜", hidden: false });
    expect(old.unlocked).toMatchObject({ day: "2026-11-01", title: "Old trophy" });
    expect(group.earned).toBe(1);
  });

  it("orders the trophy case: platinum first, then declaration order, hidden locked left out", async () => {
    const { svc } = await setup();
    const [group] = await svc.trophyCase();
    expect(group).toMatchObject({ pluginId: "f", pluginName: "Fake", enabled: true, earned: 0, total: 4, hiddenLocked: 1 });
    expect(group.trophies.map((t) => t.id)).toEqual(["f.platinum", "f.one", "f.ten"]);
    expect(group.trophies.find((t) => t.id === "f.one")!.progress).toBeNull();
  });
});
