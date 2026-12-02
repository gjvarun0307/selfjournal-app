jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import type { Db } from "@/core/db/types";
import { EventBus } from "@/core/events/bus";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";

import { gamificationSettled } from "./gamification/gamification-service";
import { ALL_PLUGINS } from "./index";
import { getRecoveryService } from "./recovery/recovery-service";

describe("ALL_PLUGINS", () => {
  it("ALL_PLUGINS has the five ids, unique", () => {
    const ids = ALL_PLUGINS.map((p) => p.id);
    expect(ids).toEqual(["journal", "habits", "recovery", "gamification", "lifestats"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("journal/habits/recovery declare tabs; gamification/lifestats do not", () => {
    const byId = Object.fromEntries(ALL_PLUGINS.map((p) => [p.id, p]));
    expect(byId.journal.tab).toEqual({ route: "index", title: "Journal", icon: "book", order: 10 });
    expect(byId.habits.tab).toEqual({ route: "habits", title: "Habits", icon: "checkmark-circle", order: 20 });
    expect(byId.recovery.tab).toEqual({ route: "recovery", title: "Recovery", icon: "leaf", order: 30 });
    expect(byId.gamification.tab).toBeUndefined();
    expect(byId.lifestats.tab).toBeUndefined();
  });

  it("declares the eight built-in entry types in order", () => {
    expect(ALL_PLUGINS.flatMap((p) => p.entryTypes ?? []).map((t) => t.id)).toEqual([
      "journal.day", "journal.game", "journal.cooked", "journal.outing", "journal.feelings",
      "habits.win", "recovery.note", "recovery.slip",
    ]);
  });
});

describe("first launch of the version that adds Gamification (spec §5)", () => {
  beforeEach(() => {
    // Only Date is faked, so promises and the DB run normally.
    jest.useFakeTimers({
      now: new Date(2026, 10, 26, 12, 0),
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

  it("Gamification receives the clean days Recovery catches up at boot", async () => {
    const services = createTestServices();
    // The install before this version: no Gamification, so no `gamification` row in plugin_state.
    const before = new PluginHost(
      ALL_PLUGINS.filter((p) => p.id !== "gamification"),
      { ...services, bus: new EventBus({ onError: jest.fn() }) },
      { onError: jest.fn() },
    );
    await before.start();
    const old = getRecoveryService(before.contextFor("recovery"));
    const b = await old.create({ name: "Alcohol", emoji: "🍷", startedOn: "2026-11-20", history: null, wins: [] });
    await old.catchUp(); // processed through Nov 25
    const state = await services.db.all<{ id: string }>("SELECT id FROM plugin_state ORDER BY id");
    expect(state.map((r) => r.id)).not.toContain("gamification");

    // Days later, this version starts: Recovery activates (its catch-up starts), then the host awaits the
    // `gamification` row's insert before activating Gamification. The insert is held until Recovery's catch-up
    // has written its marker and (without the host's gate) emitted, before Gamification subscribes: the host must
    // hold those emits. Waiting on the marker write, not on the emits, can't deadlock with the gate in place.
    jest.setSystemTime(new Date(2026, 11, 1, 12, 0));
    let insertWaiting: (() => void) | null = null;
    const slowInsertDb: Db = {
      exec: (sql) => services.db.exec(sql),
      all: (sql, params) => services.db.all(sql, params),
      first: (sql, params) => services.db.first(sql, params),
      transaction: (fn) => services.db.transaction(fn),
      run: async (sql, params) => {
        if (sql.startsWith("INSERT INTO plugin_state")) {
          await new Promise<void>((r) => {
            insertWaiting = r;
            setTimeout(r, 2000); // fallback only; the marker write releases it first
          });
          insertWaiting = null;
        }
        const result = await services.db.run(sql, params);
        // A macrotask after the marker, so an ungated batch of emits has already run.
        if (sql.includes("clean_emitted_through") && insertWaiting) setTimeout(insertWaiting, 0);
        return result;
      },
    };
    const host = new PluginHost(ALL_PLUGINS, { ...services, db: slowInsertDb }, { onError: jest.fn() });
    await host.start();
    await getRecoveryService(host.contextFor("recovery")).catchUp(); // after the boot catch-up settles
    await gamificationSettled();

    const rows = await services.db.all<{ key: string }>(
      "SELECT key FROM gamification_awards WHERE rule_id = 'recovery.clean' ORDER BY day",
    );
    expect(rows.map((r) => r.key)).toEqual(
      ["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"].map((d) => `xp:recovery.clean:${b.id}:${d}`),
    );
  });
});
