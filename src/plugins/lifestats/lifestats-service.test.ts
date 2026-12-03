let mockUuid = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${++mockUuid}` }));

import { shiftDay, type DayKey } from "@/core/days/days";
import type { AppEvents } from "@/core/events/types";
import { statAction, type StatTarget } from "@/core/lifestats/types";
import { PluginHost } from "@/core/plugins/host";
import type { PluginDefinition } from "@/core/plugins/types";
import { createTestServices } from "@/core/test-services";

import { lifestatsPlugin } from "./index";
import {
  createLifeStatsService,
  getLifeStatsService,
  lifestatsSettled,
  StatCountError,
} from "./lifestats-service";
import { KEEP } from "./numbers";

declare module "@/core/events/types" {
  interface AppEvents {
    "test.did": { id: string; target: string; day: DayKey };
    "test.added": { id: string };
  }
}

const TODAY: DayKey = "2026-12-02";

beforeEach(() => {
  // Only Date is faked, so promises and the DB run normally. Today is 2026-12-02.
  jest.useFakeTimers({
    now: new Date(2026, 11, 2, 12, 0),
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

const didAction = statAction({
  id: "f.did",
  event: "test.did",
  points: 10,
  target: (p) => p.target,
  key: (p) => p.id,
  day: (p) => p.day,
});

async function setup(initialTargets: StatTarget[] = []) {
  const services = createTestServices();
  let targets = initialTargets;
  let hold: Promise<void> | null = null;
  const fake: PluginDefinition = {
    id: "f",
    name: "Fake",
    description: "",
    icon: "x",
    lifeStats: {
      actions: [didAction],
      targets: async () => {
        if (hold) await hold;
        return targets;
      },
      suggestOn: ["test.added"],
    },
  };
  const host = new PluginHost([fake, lifestatsPlugin], services, { onError: jest.fn() });
  await host.start();
  await lifestatsSettled();
  const svc = getLifeStatsService(host.contextFor("lifestats"));
  const changed: AppEvents["lifestats.changed"][] = [];
  services.bus.on("lifestats.changed", (p) => {
    changed.push(p);
  });
  const emit = async <K extends keyof AppEvents>(type: K, payload: AppEvents[K]) => {
    await host.contextFor("f").bus.emit(type, payload);
    await lifestatsSettled();
  };
  const did = (id: string, target: string, day: DayKey = TODAY) => emit("test.did", { id, target, day });
  const gains = () =>
    services.db.all<{ key: string; stat_id: string; day: string; points: number }>(
      "SELECT key, stat_id, day, points FROM lifestats_gains ORDER BY rowid",
    );
  const pointsOf = async (id: string, today: DayKey = TODAY) =>
    (await svc.levels(today)).find((l) => l.id === id)?.points;
  const setTargets = (t: StatTarget[]) => {
    targets = t;
  };
  const setHold = (h: Promise<void> | null) => {
    hold = h;
  };
  return { services, host, svc, changed, emit, did, gains, pointsOf, setTargets, setHold };
}

describe("stats", () => {
  it("starts with the five defaults in order", async () => {
    const { svc } = await setup();
    expect(await svc.stats()).toEqual([
      { id: "discipline", name: "Discipline", emoji: "🎯", position: 0, removed: false },
      { id: "body", name: "Body", emoji: "💪", position: 1, removed: false },
      { id: "mind", name: "Mind", emoji: "🧠", position: 2, removed: false },
      { id: "heart", name: "Heart", emoji: "💛", position: 3, removed: false },
      { id: "craft", name: "Craft", emoji: "🛠️", position: 4, removed: false },
    ]);
  });

  it("starts every stat at rank 1 with no points", async () => {
    const { svc } = await setup();
    const levels = await svc.levels(TODAY);
    expect(levels.map((l) => l.id)).toEqual(["discipline", "body", "mind", "heart", "craft"]);
    for (const l of levels) expect(l).toMatchObject({ points: 0, rank: 1, progress: 0 });
  });

  it("uses the injected today by default", async () => {
    const { host, svc } = await setup();
    await svc.setMapping("f.did", "t", ["body"]);
    const later = createLifeStatsService(host.contextFor("lifestats"), { today: () => shiftDay(TODAY, 10) });
    later.record(host.contextFor("lifestats").plugins.lifeStatsSources()[0], didAction, {
      id: "a", target: "t", day: TODAY,
    });
    await lifestatsSettled();
    const body = (await later.levels()).find((l) => l.id === "body")!;
    expect(body.points).toBeCloseTo(10 * KEEP ** 10, 6);
  });
});

describe("gains", () => {
  it("one event pays each mapped stat once; the same payload again adds nothing", async () => {
    const { svc, did, gains, changed, pointsOf } = await setup();
    await svc.setMapping("f.did", "t", ["body", "mind"]);
    await did("a", "t");
    expect(await gains()).toEqual([
      { key: "f.did:a", stat_id: "body", day: TODAY, points: 10 },
      { key: "f.did:a", stat_id: "mind", day: TODAY, points: 10 },
    ]);
    expect(await pointsOf("body")).toBeGreaterThan(0);
    expect(await pointsOf("mind")).toBeGreaterThan(0);
    expect(changed).toEqual([{ statIds: ["body", "mind"], day: TODAY }]);

    await did("a", "t");
    expect(await gains()).toHaveLength(2);
    expect(changed).toHaveLength(1);
  });

  it("notifies subscribers after a gain", async () => {
    const { svc, did } = await setup();
    await svc.setMapping("f.did", "t", ["body"]);
    const listener = jest.fn();
    svc.subscribe(listener);
    await did("a", "t");
    expect(listener).toHaveBeenCalled();
  });

  it("a remap never moves an earlier gain", async () => {
    const { svc, did, gains } = await setup();
    await svc.setMapping("f.did", "t", ["body"]);
    await did("a", "t");
    await svc.setMapping("f.did", "t", ["heart"]);
    await did("b", "t");
    expect((await gains()).map((g) => [g.key, g.stat_id])).toEqual([
      ["f.did:a", "body"],
      ["f.did:b", "heart"],
    ]);
  });

  it("an unmapped target adds nothing and emits nothing", async () => {
    const { did, gains, changed } = await setup();
    await did("a", "nobody");
    expect(await gains()).toEqual([]);
    expect(changed).toEqual([]);
  });

  it("the emitter never waits on the gain", async () => {
    const { host, svc, gains, setHold } = await setup();
    await svc.setMapping("f.did", "t", ["body"]);
    let release!: () => void;
    setHold(new Promise<void>((r) => (release = r)));
    // A suggestion sync waiting on a source holds the queue; the event must still return at once.
    svc.syncSuggestions();
    await host.contextFor("f").bus.emit("test.did", { id: "a", target: "t", day: TODAY });
    expect(await gains()).toEqual([]);
    release();
    await lifestatsSettled();
    expect(await gains()).toHaveLength(1);
  });
});

describe("removing, restoring and adding stats", () => {
  it("a removed stat gets nothing new, leaves levels and comes back decayed to today", async () => {
    const { svc, did, gains, pointsOf } = await setup();
    await svc.setMapping("f.did", "t", ["craft"]);
    await did("a", "t");
    await svc.remove("craft");
    await did("b", "t");
    expect((await gains()).map((g) => g.key)).toEqual(["f.did:a"]);
    expect((await svc.levels(TODAY)).map((l) => l.id)).toEqual(["discipline", "body", "mind", "heart"]);
    expect((await svc.stats()).find((s) => s.id === "craft")?.removed).toBe(true);

    await svc.restore("craft");
    const later = shiftDay(TODAY, 20);
    expect(await pointsOf("craft", later)).toBeCloseTo(10 * KEEP ** 20, 6);
  });

  it("keeps between 3 and 6 shown stats", async () => {
    const { svc } = await setup();
    await svc.remove("craft");
    await svc.remove("heart");
    expect((await svc.levels(TODAY)).length).toBe(3);
    await expect(svc.remove("mind")).rejects.toBeInstanceOf(StatCountError);

    const ids = [await svc.add("Sleep", "😴"), await svc.add("Money", "🪙"), await svc.add("Home", "🏠")];
    expect(ids.every((id) => /^stat-/.test(id))).toBe(true);
    const shown = await svc.levels(TODAY);
    expect(shown.map((l) => l.name)).toEqual(["Discipline", "Body", "Mind", "Sleep", "Money", "Home"]);
    await expect(svc.add("Seven", "7️⃣")).rejects.toBeInstanceOf(StatCountError);
    await expect(svc.restore("craft")).rejects.toBeInstanceOf(StatCountError);
  });

  it("adds a new stat last", async () => {
    const { svc } = await setup();
    const id = await svc.add("  Sleep  ", "😴");
    const stats = await svc.stats();
    expect(stats[stats.length - 1]).toEqual({ id, name: "Sleep", emoji: "😴", position: 5, removed: false });
  });
});

describe("stat changes tell Gamification to recheck", () => {
  it("removing, restoring and adding a stat each emit lifestats.changed with a valid payload", async () => {
    const { svc, changed } = await setup();
    await svc.remove("craft");
    expect(changed).toEqual([{ statIds: ["craft"], day: TODAY }]);
    await svc.restore("craft");
    expect(changed[1]).toEqual({ statIds: ["craft"], day: TODAY });
    await svc.remove("craft");
    const id = await svc.add("Sleep", "\u{1F634}");
    expect(changed[changed.length - 1]).toEqual({ statIds: [id], day: TODAY });
    expect(changed).toHaveLength(4);
  });

  it("emits nothing when the stat was already removed or shown", async () => {
    const { svc, changed } = await setup();
    await svc.restore("craft");
    await svc.remove("craft");
    await svc.remove("craft");
    expect(changed).toHaveLength(1);
  });
});

describe("rename", () => {
  it("needs a name of 1 to 20 characters", async () => {
    const { svc } = await setup();
    await expect(svc.rename("heart", "   ", "💛")).rejects.toThrow();
    await expect(svc.rename("heart", "x".repeat(21), "💛")).rejects.toThrow();
    await svc.rename("heart", "x".repeat(20), "💛");
  });

  it("keeps the id", async () => {
    const { svc } = await setup();
    await svc.rename("heart", "Spirit", "🌿");
    expect((await svc.stats()).find((s) => s.id === "heart")).toMatchObject({ name: "Spirit", emoji: "🌿" });
  });
});

describe("mappings", () => {
  it("replaces the set and lists it", async () => {
    const { svc } = await setup();
    await svc.setMapping("f.did", "t", ["body", "mind"]);
    await svc.setMapping("f.did", "t", ["heart"]);
    await svc.setMapping("f.did", "u", ["craft", "body"]);
    expect(await svc.mappings()).toEqual([
      { actionId: "f.did", targetId: "t", statIds: ["heart"] },
      { actionId: "f.did", targetId: "u", statIds: ["body", "craft"] },
    ]);
  });

  it("allows at most 2 stats per target", async () => {
    const { svc } = await setup();
    await expect(svc.setMapping("f.did", "t", ["body", "mind", "heart"])).rejects.toThrow();
    expect(await svc.mappings()).toEqual([]);
  });
});

describe("suggestions", () => {
  const target = (id: string, hint?: StatTarget["hint"]): StatTarget => ({
    actionId: "f.did", id, label: id, emoji: "•", ...(hint ? { hint } : {}),
  });

  it("maps unseen targets to their hint's shown stat once, and a cleared mapping stays cleared", async () => {
    const { services, svc, setTargets, emit } = await setup();
    await svc.remove("craft");
    setTargets([target("a", "body"), target("b", "craft"), target("c")]);
    await emit("test.added", { id: "x" });
    expect(await svc.mappings()).toEqual([{ actionId: "f.did", targetId: "a", statIds: ["body"] }]);
    const seen = await services.db.all<{ target_id: string }>(
      "SELECT target_id FROM lifestats_seen ORDER BY target_id",
    );
    expect(seen.map((s) => s.target_id)).toEqual(["a", "b", "c"]);

    await svc.setMapping("f.did", "a", []);
    svc.syncSuggestions();
    await lifestatsSettled();
    expect(await svc.mappings()).toEqual([]);
  });

  it("suggests targets already there at start", async () => {
    const { svc } = await setup([target("a", "mind")]);
    expect(await svc.mappings()).toEqual([{ actionId: "f.did", targetId: "a", statIds: ["mind"] }]);
  });

  it("never suggests a target the user mapped first", async () => {
    const { svc, setTargets } = await setup();
    await svc.setMapping("f.did", "a", ["heart"]);
    setTargets([target("a", "body")]);
    svc.syncSuggestions();
    await lifestatsSettled();
    expect(await svc.mappings()).toEqual([{ actionId: "f.did", targetId: "a", statIds: ["heart"] }]);
  });
});
