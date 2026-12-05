import { createTestServices } from "@/core/test-services";
import { PluginHost } from "./host";
import type { PluginDefinition } from "./types";

declare module "@/core/events/types" {
  interface AppEvents {
    "test.ping": { n: number };
  }
}

function setup() {
  const services = createTestServices();
  return { db: services.db, bus: services.bus, ctx: services };
}

const plain = (id: string): PluginDefinition => ({ id, name: id, description: id, icon: id });

describe("PluginHost", () => {
  it("first start enables all plugins and persists state", async () => {
    const { db, ctx } = setup();
    const host = new PluginHost([plain("a"), plain("b")], ctx);
    await host.start();
    expect(host.enabledIds()).toEqual(["a", "b"]);
    const rows = await db.all<{ id: string; enabled: number }>("SELECT id, enabled FROM plugin_state ORDER BY id");
    expect(rows).toEqual([{ id: "a", enabled: 1 }, { id: "b", enabled: 1 }]);
  });

  it("runs migrations of disabled plugins too", async () => {
    const { db, ctx } = setup();
    await new PluginHost([plain("a")], ctx).start();
    await db.run("UPDATE plugin_state SET enabled = 0 WHERE id = 'a'");
    const def = { ...plain("a"), migrations: [{ id: "a:001", up: "CREATE TABLE a_data (x INTEGER)" }] };
    const host = new PluginHost([def], ctx);
    await host.start();
    expect(host.isEnabled("a")).toBe(false);
    expect(await db.all("SELECT * FROM a_data")).toEqual([]);
  });

  it("disable calls cleanup; enable re-activates; data table untouched", async () => {
    const { db, ctx } = setup();
    const cleanup = jest.fn();
    const activate = jest.fn(() => cleanup);
    const def: PluginDefinition = {
      ...plain("a"), activate,
      migrations: [{ id: "a:001", up: "CREATE TABLE a_data (x INTEGER)" }],
    };
    const host = new PluginHost([def], ctx);
    await host.start();
    await db.run("INSERT INTO a_data (x) VALUES (1)");
    expect(activate).toHaveBeenCalledTimes(1);
    await host.setEnabled("a", false);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(host.isEnabled("a")).toBe(false);
    await host.setEnabled("a", true);
    expect(activate).toHaveBeenCalledTimes(2);
    expect(await db.all("SELECT x FROM a_data")).toEqual([{ x: 1 }]);
  });

  it("toggling off→on→off→on leaves exactly one subscription", async () => {
    const { ctx, bus } = setup();
    const handler = jest.fn();
    const def: PluginDefinition = {
      ...plain("a"),
      activate: (c) => c.bus.on("test.ping", handler),
    };
    const host = new PluginHost([def], ctx);
    await host.start();
    // fire concurrently to also exercise serialization
    await Promise.all([
      host.setEnabled("a", false),
      host.setEnabled("a", true),
      host.setEnabled("a", false),
      host.setEnabled("a", true),
    ]);
    await bus.emit("test.ping", { n: 1 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(host.isEnabled("a")).toBe(true);
  });

  it("ignores stored ids of plugins that no longer exist", async () => {
    const { db, ctx } = setup();
    await new PluginHost([plain("a")], ctx).start();
    await db.run("INSERT INTO plugin_state (id, enabled) VALUES ('ghost', 1)");
    const host = new PluginHost([plain("a")], ctx);
    await expect(host.start()).resolves.toBeUndefined();
    expect(host.enabledIds()).toEqual(["a"]);
  });

  it("state persists across hosts", async () => {
    const { db, ctx } = setup();
    const h1 = new PluginHost([plain("a"), plain("b")], ctx);
    await h1.start();
    await h1.setEnabled("b", false);
    const h2 = new PluginHost([plain("a"), plain("b")], ctx);
    await h2.start();
    expect(h2.isEnabled("b")).toBe(false);
    expect(h2.isEnabled("a")).toBe(true);
    expect(db).toBeDefined();
  });

  it("throws on duplicate plugin ids", () => {
    const { ctx } = setup();
    expect(() => new PluginHost([plain("a"), plain("a")], ctx)).toThrow(/duplicate/i);
  });

  it("notifies subscribers on change", async () => {
    const { ctx } = setup();
    const host = new PluginHost([plain("a")], ctx);
    await host.start();
    const l = jest.fn();
    const off = host.subscribe(l);
    await host.setEnabled("a", true); // unchanged: no-op
    expect(l).not.toHaveBeenCalled();
    await host.setEnabled("a", false);
    expect(l).toHaveBeenCalledTimes(1);
    off();
    await host.setEnabled("a", true);
    expect(l).toHaveBeenCalledTimes(1);
  });

  it("notifies subscribers once start has activated every enabled plugin", async () => {
    const { ctx } = setup();
    const seen: string[][] = [];
    const a: PluginDefinition = {
      ...plain("a"),
      activate: (c) => c.plugins.subscribe(() => seen.push(host.enabledIds())),
    };
    const host = new PluginHost([a, plain("b")], ctx);
    await host.start();
    expect(seen).toEqual([["a", "b"]]);
  });

  it("throws on unknown id in setEnabled", async () => {
    const { ctx } = setup();
    const host = new PluginHost([plain("a")], ctx);
    await host.start();
    await expect(host.setEnabled("nope", true)).rejects.toThrow(/unknown/i);
  });

  it("a throwing activate does not crash start and is reported", async () => {
    const { ctx } = setup();
    const onError = jest.fn();
    const bad: PluginDefinition = { ...plain("bad"), activate: () => { throw new Error("boom"); } };
    const host = new PluginHost([bad, plain("ok")], ctx, { onError });
    await expect(host.start()).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(host.isEnabled("bad")).toBe(true);
  });

  it("contextFor gives each plugin scoped settings", async () => {
    const { ctx } = setup();
    const host = new PluginHost([plain("a"), plain("b")], ctx);
    await host.start();
    await host.contextFor("a").settings.set("k", "1");
    expect(await ctx.settings.get("plugin.a.k")).toBe("1");
    expect(await host.contextFor("b").settings.get("k")).toBeNull();
    expect(host.contextFor("a")).toBe(host.contextFor("a"));
    expect(host.contextFor("a").pluginId).toBe("a");
    expect(() => host.contextFor("zzz")).toThrow();
  });

  it("contextFor shares the core media store; its key is out of reach of plugin settings", async () => {
    const { ctx } = setup();
    const host = new PluginHost([plain("a")], ctx);
    await host.start();
    expect(host.contextFor("a").media).toBe(ctx.media);
    await ctx.media.importImage("file:///cache/a.jpg");
    expect(await ctx.settings.get("media.key")).toMatch(/^[0-9a-f]{64}$/);
    expect(await host.contextFor("a").settings.get("media.key")).toBeNull();
  });

  it("host drops a plugin's subscriptions on disable without a cleanup", async () => {
    const { ctx, bus } = setup();
    const h = jest.fn();
    const def: PluginDefinition = {
      ...plain("a"),
      activate(c) {
        c.bus.on("test.ping", h);
      },
    };
    const host = new PluginHost([def], ctx);
    await host.start();
    await host.setEnabled("a", false);
    await bus.emit("test.ping", { n: 1 });
    expect(h).not.toHaveBeenCalled();
    await host.setEnabled("a", true);
    await bus.emit("test.ping", { n: 2 });
    expect(h).toHaveBeenCalledTimes(1);
  });

  it("a disabled plugin's context neither subscribes nor emits", async () => {
    const { ctx, bus } = setup();
    const host = new PluginHost([plain("a")], ctx);
    await host.start();
    await host.setEnabled("a", false);
    const own = jest.fn();
    const other = jest.fn();
    const off = host.contextFor("a").bus.on("test.ping", own);
    expect(typeof off).toBe("function");
    bus.on("test.ping", other);
    await expect(host.contextFor("a").bus.emit("test.ping", { n: 1 })).resolves.toBeUndefined();
    await bus.emit("test.ping", { n: 2 });
    expect(own).not.toHaveBeenCalled();
    expect(other).toHaveBeenCalledTimes(1);
    expect(other).toHaveBeenCalledWith({ n: 2 });
  });

  it("a throwing change listener does not reject setEnabled", async () => {
    const { ctx } = setup();
    const onError = jest.fn();
    const host = new PluginHost([plain("a")], ctx, { onError });
    await host.start();
    host.subscribe(() => {
      throw new Error("x");
    });
    await expect(host.setEnabled("a", false)).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("start() is serialized with setEnabled", async () => {
    const { ctx } = setup();
    const cleanup = jest.fn();
    const activate = jest.fn(() => cleanup);
    const host = new PluginHost([{ ...plain("a"), activate }], ctx);
    const p = host.start();
    const q = host.setEnabled("a", false);
    await Promise.all([p, q]);
    expect(host.isEnabled("a")).toBe(false);
    expect(activate).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
  it("events emitted during start reach plugins activated later", async () => {
    const { ctx } = setup();
    const received = jest.fn();
    const a: PluginDefinition = {
      ...plain("a"),
      activate(c) {
        void (async () => {
          await c.db.run("UPDATE plugin_state SET enabled = 1 WHERE id = ?", ["a"]);
          await c.bus.emit("test.ping", { n: 1 });
        })();
      },
    };
    const b: PluginDefinition = { ...plain("b"), activate: (c) => c.bus.on("test.ping", received) };
    // A fresh DB: first launch, so the host awaits a plugin_state insert between the two activations.
    const host = new PluginHost([a, b], ctx);
    await host.start();
    await new Promise((r) => setImmediate(r));
    expect(received).toHaveBeenCalledWith({ n: 1 });
  });

  it("emits after start are delivered at once", async () => {
    const { ctx, bus } = setup();
    const host = new PluginHost([plain("a")], ctx);
    await host.start();
    const h = jest.fn();
    bus.on("test.ping", h);
    await host.contextFor("a").bus.emit("test.ping", { n: 2 });
    expect(h).toHaveBeenCalledWith({ n: 2 });
  });

  describe("entry types", () => {
    const et = (id: string) => ({
      id,
      name: id,
      description: id,
      icon: "book",
      fields: [{ key: "t", label: "T", kind: "text" as const }],
      photos: false,
      card: { variant: "note" as const, tint: "sage" as const },
      templateId: id.split(".")[1],
    });
    const withTypes = (id: string, names: string[]): PluginDefinition => ({
      ...plain(id),
      entryTypes: names.map((n) => et(`${id}.${n}`)),
    });

    it("entryTypes() excludes disabled plugins; entryType() still finds them", async () => {
      const { ctx } = setup();
      const host = new PluginHost([withTypes("a", ["x"]), withTypes("b", ["y"])], ctx);
      await host.start();
      await host.setEnabled("b", false);
      expect(host.entryTypes(host.enabledIds()).map((t) => t.id)).toEqual(["a.x"]);
      expect(host.entryType("b.y")?.id).toBe("b.y");
      expect(host.entryType("nope.z")).toBeUndefined();
    });

    it("entryTypes(ids) follows the ids it is given, in plugin order", async () => {
      const { ctx } = setup();
      const host = new PluginHost([withTypes("a", ["x"]), withTypes("b", ["y"])], ctx);
      await host.start();
      await host.setEnabled("b", false);
      // The UI passes useEnabledPlugins()'s value, so the result depends on it (React Compiler memoizes on inputs).
      expect(host.entryTypes(["b", "a"]).map((t) => t.id)).toEqual(["a.x", "b.y"]);
      expect(host.entryTypes(["b"]).map((t) => t.id)).toEqual(["b.y"]);
      expect(host.entryTypes(["nope"])).toEqual([]);
    });

    it("throws when two plugins share a type id", () => {
      const { ctx } = setup();
      const dup = { ...withTypes("b", []), entryTypes: [et("a.x")] };
      expect(() => new PluginHost([withTypes("a", ["x"]), dup], ctx)).toThrow();
    });
  });

  describe("rewards and contributions", () => {
    const rewards = (name: string) => ({
      xp: [],
      achievements: [],
      measure: async () => ({ [name]: 1 }),
    });

    it("rewardSources lists plugins with rewards and follows setEnabled", async () => {
      const { ctx } = setup();
      const host = new PluginHost([{ ...plain("a"), rewards: rewards("a") }, plain("b"), { ...plain("c"), rewards: rewards("c") }], ctx);
      await host.start();
      const dir = host.contextFor("b").plugins;
      expect(dir.rewardSources().map((s) => [s.pluginId, s.pluginName, s.enabled])).toEqual([["a", "a", true], ["c", "c", true]]);
      await host.setEnabled("c", false);
      expect(dir.rewardSources().map((s) => s.enabled)).toEqual([true, false]);
    });

    it("source measure() runs with that plugin's own context", async () => {
      const { ctx } = setup();
      let seen = "";
      const r = { xp: [], achievements: [], measure: async (c: { pluginId: string }) => { seen = c.pluginId; return {}; } };
      const host = new PluginHost([{ ...plain("a"), rewards: r }], ctx);
      await host.start();
      await host.contextFor("a").plugins.rewardSources()[0].measure();
      expect(seen).toBe("a");
    });

    it("plugins.subscribe fires after setEnabled and can unsubscribe", async () => {
      const { ctx } = setup();
      const host = new PluginHost([plain("a")], ctx);
      await host.start();
      const fn = jest.fn();
      const off = host.contextFor("a").plugins.subscribe(fn);
      await host.setEnabled("a", false);
      expect(fn).toHaveBeenCalledTimes(1);
      off();
      await host.setEnabled("a", true);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("meSections and overlays list enabled plugins only, sorted by order", async () => {
      const { ctx } = setup();
      const A = () => null, B = () => null, C = () => null, D = () => null;
      const host = new PluginHost([
        { ...plain("a"), meSection: { order: 20, component: A }, overlay: A },
        { ...plain("b"), meSection: { order: 10, component: B } },
        { ...plain("c"), meSection: { order: 20, component: C }, overlay: C },
        { ...plain("d"), meSection: { order: 5, component: D }, overlay: D },
      ], ctx);
      await host.start();
      await host.setEnabled("d", false);
      const ids = host.enabledIds();
      expect(host.meSections(ids)).toEqual([
        { pluginId: "b", order: 10, component: B },
        { pluginId: "a", order: 20, component: A },
        { pluginId: "c", order: 20, component: C },
      ]);
      expect(host.overlays(ids)).toEqual([{ pluginId: "a", component: A }, { pluginId: "c", component: C }]);
    });

    it("meSections(ids) and overlays(ids) follow the ids they are given, not the host's state", async () => {
      const { ctx } = setup();
      const A = () => null, D = () => null;
      const host = new PluginHost([
        { ...plain("a"), meSection: { order: 20, component: A }, overlay: A },
        { ...plain("d"), meSection: { order: 5, component: D }, overlay: D },
      ], ctx);
      await host.start();
      await host.setEnabled("d", false);
      expect(host.meSections(["a", "d"]).map((s) => s.pluginId)).toEqual(["d", "a"]);
      expect(host.overlays(["d", "a"]).map((o) => o.pluginId)).toEqual(["a", "d"]);
      expect(host.meSections([])).toEqual([]);
      expect(host.overlays(["nope"])).toEqual([]);
    });

    it("the constructor throws on invalid rewards", () => {
      const { ctx } = setup();
      const bad = { xp: [], achievements: [{ id: "b.x", title: "", description: "", icon: "", tier: "bronze" as const, measure: "m", target: 1 }], measure: async () => ({}) };
      expect(() => new PluginHost([{ ...plain("a"), rewards: bad }], ctx)).toThrow(/a\./);
    });
  });

  describe("stickers", () => {
    it("stickerSources lists plugins with stickers, with enabled and a bound list", async () => {
      const { ctx } = setup();
      const list = async (c: { pluginId: string }) => [{ id: `${c.pluginId}.s`, emoji: "🌱", label: "S" }];
      const host = new PluginHost([{ ...plain("a"), stickers: { list } }, plain("b"), { ...plain("c"), stickers: { list } }], ctx);
      await host.start();
      await host.setEnabled("c", false);
      const sources = host.contextFor("b").plugins.stickerSources();
      expect(sources.map((s) => [s.pluginId, s.enabled])).toEqual([["a", true], ["c", false]]);
      expect((await sources[0].list()).map((x) => x.id)).toEqual(["a.s"]);
      expect((await sources[1].list()).map((x) => x.id)).toEqual(["c.s"]);
    });
  });

  describe("life stats", () => {
    const stats = (over: object = {}) => ({
      actions: [{ id: "a.tick", event: "x" as never, points: 10, target: () => "t", key: () => "k", day: () => "2026-01-01" as never }],
      targets: async (c: { pluginId: string }) => [{ actionId: "a.tick", id: c.pluginId, label: "L", emoji: "🌱" }],
      ...over,
    });

    it("lifeStatsSources lists plugins with lifeStats and follows setEnabled", async () => {
      const { ctx } = setup();
      const host = new PluginHost([{ ...plain("a"), lifeStats: stats() }, plain("b")], ctx);
      await host.start();
      const dir = host.contextFor("b").plugins;
      expect(dir.lifeStatsSources().map((s) => [s.pluginId, s.pluginName, s.enabled])).toEqual([["a", "a", true]]);
      await host.setEnabled("a", false);
      expect(dir.lifeStatsSources().map((s) => s.enabled)).toEqual([false]);
    });

    it("source targets() runs with that plugin's own context", async () => {
      const { ctx } = setup();
      const host = new PluginHost([{ ...plain("a"), lifeStats: stats() }], ctx);
      await host.start();
      const t = await host.contextFor("a").plugins.lifeStatsSources()[0].targets();
      expect(t.map((x) => x.id)).toEqual(["a"]);
    });

    it("the constructor throws on invalid lifeStats", () => {
      const { ctx } = setup();
      const bad = stats({ actions: [{ id: "b.tick", event: "x" as never, points: 1, target: () => "", key: () => "", day: () => "2026-01-01" as never }] });
      expect(() => new PluginHost([{ ...plain("a"), lifeStats: bad }], ctx)).toThrow(/a\./);
    });
  });
});
