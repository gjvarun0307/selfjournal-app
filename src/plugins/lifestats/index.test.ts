import type { DayKey } from "@/core/days/days";
import { statAction } from "@/core/lifestats/types";
import { PluginHost } from "@/core/plugins/host";
import type { PluginDefinition } from "@/core/plugins/types";
import { createTestServices } from "@/core/test-services";

import { lifestatsPlugin } from "./index";
import { getLifeStatsService, lifestatsSettled } from "./lifestats-service";

declare module "@/core/events/types" {
  interface AppEvents {
    "wire.did": { id: string; day: DayKey };
  }
}

const TODAY: DayKey = "2026-12-02";

beforeEach(() => {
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
});

async function setup() {
  const services = createTestServices();
  const wire: PluginDefinition = {
    id: "w",
    name: "Wire",
    description: "",
    icon: "x",
    lifeStats: {
      actions: [
        statAction({ id: "w.did", event: "wire.did", points: 10, target: () => "only", key: (p) => p.id, day: (p) => p.day }),
      ],
      targets: async () => [{ actionId: "w.did", id: "only", label: "Only", emoji: "•", hint: "body" }],
    },
  };
  const host = new PluginHost([wire, lifestatsPlugin], services, { onError: jest.fn() });
  await host.start();
  await lifestatsSettled();
  const emit = async (id: string, day: DayKey = TODAY) => {
    await host.contextFor("w").bus.emit("wire.did", { id, day });
    await lifestatsSettled();
  };
  const svc = getLifeStatsService(host.contextFor("lifestats"));
  return { services, host, emit, svc };
}

describe("lifestats plugin", () => {
  it("runs lifestats:001", async () => {
    const { services } = await setup();
    const tables = await services.db.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'lifestats_%' ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual([
      "lifestats_gains", "lifestats_mappings", "lifestats_seen", "lifestats_stats",
    ]);
  });

  it("counts only while on, and on again shows the earlier gain", async () => {
    const { services, host, emit, svc } = await setup();
    await emit("a");
    const rows = () => services.db.all<{ key: string; stat_id: string }>("SELECT key, stat_id FROM lifestats_gains");
    expect(await rows()).toEqual([{ key: "w.did:a", stat_id: "body" }]);

    await host.setEnabled("lifestats", false);
    await emit("b");
    expect(await rows()).toHaveLength(1);

    await host.setEnabled("lifestats", true);
    await lifestatsSettled();
    const body = (await svc.levels(TODAY)).find((l) => l.id === "body")!;
    expect(body.points).toBe(10);
  });
});
