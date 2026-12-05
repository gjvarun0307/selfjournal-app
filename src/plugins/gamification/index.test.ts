import { AppState, type AppStateStatus } from "react-native";

import type { DayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import type { PluginDefinition } from "@/core/plugins/types";
import { xpRule } from "@/core/rewards/types";
import { createTestServices } from "@/core/test-services";

import { gamificationSettled, getGamificationService } from "./gamification-service";
import { gamificationPlugin } from "./index";

declare module "@/core/events/types" {
  interface AppEvents {
    "wire.done": { id: string; day: DayKey };
    "wire.recheck": { id: string };
  }
}

let listener: ((s: AppStateStatus) => void) | null = null;
const remove = jest.fn();

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date(2026, 11, 1, 12, 0),
    doNotFake: [
      "hrtime", "nextTick", "performance", "queueMicrotask", "requestAnimationFrame", "cancelAnimationFrame",
      "requestIdleCallback", "cancelIdleCallback", "setImmediate", "clearImmediate", "setInterval",
      "clearInterval", "setTimeout", "clearTimeout",
    ],
  });
  listener = null;
  remove.mockClear();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_t, l) => {
    listener = l as (s: AppStateStatus) => void;
    return { remove } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function setup() {
  const services = createTestServices();
  let count = 0;
  const measure = jest.fn(async () => ({ count }));
  const source: PluginDefinition = {
    id: "w",
    name: "Wire",
    description: "",
    icon: "x",
    rewards: {
      xp: [xpRule({ id: "w.done", event: "wire.done", xp: 10, key: (p) => p.id, day: (p) => p.day })],
      achievements: [
        { id: "w.one", title: "One", description: "", icon: "🥉", tier: "bronze", measure: "count", target: 1 },
        { id: "w.two", title: "Two", description: "", icon: "🥉", tier: "bronze", measure: "count", target: 2 },
        { id: "w.three", title: "Three", description: "", icon: "🥉", tier: "bronze", measure: "count", target: 3 },
      ],
      recheckOn: ["wire.recheck"],
      measure,
    },
  };
  const other: PluginDefinition = { id: "o", name: "Other", description: "", icon: "x" };
  const host = new PluginHost([source, other, gamificationPlugin], services, { onError: jest.fn() });
  await host.start();
  await gamificationSettled();
  const unlocked = async () =>
    (
      await services.db.all<{ rule_id: string }>("SELECT rule_id FROM gamification_awards WHERE kind = 'unlock' ORDER BY rowid")
    ).map((r) => r.rule_id);
  const setCount = (n: number) => {
    count = n;
  };
  return { services, host, measure, unlocked, setCount };
}

describe("gamification plugin", () => {
  it("runs gamification:001", async () => {
    const { services } = await setup();
    const tables = await services.db.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'gamification_%' ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual(["gamification_awards", "gamification_progress"]);
  });

  it("checks at start", async () => {
    const { measure } = await setup();
    expect(measure).toHaveBeenCalled();
  });

  it("a rule's event reaches the award log once settled", async () => {
    const { services, host } = await setup();
    await host.contextFor("w").bus.emit("wire.done", { id: "a", day: "2026-12-01" });
    await gamificationSettled();
    const rows = await services.db.all("SELECT key, xp FROM gamification_awards");
    expect(rows).toEqual([{ key: "xp:w.done:a", xp: 10 }]);
    const summary = await getGamificationService(host.contextFor("gamification")).summary();
    expect(summary.xp).toBe(10);
  });

  it("the emitter never waits on the award or the measure it triggers", async () => {
    const { host, measure } = await setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    measure.mockImplementation(async () => {
      await gate;
      return { count: 0 };
    });
    let returned = false;
    await host
      .contextFor("w")
      .bus.emit("wire.done", { id: "a", day: "2026-12-01" })
      .then(() => (returned = true));
    await host.contextFor("w").bus.emit("wire.recheck", { id: "x" });
    expect(returned).toBe(true);
    release();
    await gamificationSettled();
  });

  it("re-checks on a recheckOn event, on returning to the app, and when a plugin is toggled", async () => {
    const { host, unlocked, setCount } = await setup();
    setCount(1);
    await host.contextFor("w").bus.emit("wire.recheck", { id: "x" });
    await gamificationSettled();
    expect(await unlocked()).toEqual(["w.one"]);

    setCount(2);
    listener!("active");
    await gamificationSettled();
    expect(await unlocked()).toEqual(["w.one", "w.two"]);

    setCount(3);
    await host.setEnabled("o", false);
    await gamificationSettled();
    expect(await unlocked()).toEqual(["w.one", "w.two", "w.three", "w.platinum"]);
  });

  it("stickers lists every unlock newest first, quiet and platinum included", async () => {
    const { host, setCount } = await setup();
    setCount(1);
    await host.contextFor("w").bus.emit("wire.recheck", { id: "x" });
    await gamificationSettled();
    jest.setSystemTime(new Date(2026, 11, 2, 12, 0));
    setCount(3);
    await host.contextFor("w").bus.emit("wire.recheck", { id: "x" });
    await gamificationSettled();
    const ctx = host.contextFor("gamification");
    const stickers = await gamificationPlugin.stickers!.list(ctx);
    const unlocks = await getGamificationService(host.contextFor("gamification")).unlocks();
    expect(stickers).toEqual(
      unlocks.map((u) => ({ id: u.achievementId, emoji: u.icon, label: u.title, tier: u.tier, day: u.day })),
    );
    expect(stickers.map((s) => s.id)).toEqual(expect.arrayContaining(["w.one", "w.two", "w.three", "w.platinum"]));
    expect(stickers[stickers.length - 1]).toMatchObject({ id: "w.one", day: "2026-12-01", tier: "bronze", emoji: "🥉", label: "One" });
    expect(stickers[0].day).toBe("2026-12-02");
  });

  it("cleanup removes the AppState and directory listeners", async () => {
    const { host, measure } = await setup();
    await host.setEnabled("gamification", false);
    await gamificationSettled();
    expect(remove).toHaveBeenCalled();
    measure.mockClear();
    await host.setEnabled("o", false);
    await gamificationSettled();
    expect(measure).not.toHaveBeenCalled();
  });
});
