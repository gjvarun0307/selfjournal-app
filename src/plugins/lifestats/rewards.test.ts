import { shiftDay, type DayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { validateRewards } from "@/core/rewards/validate";
import { createTestServices } from "@/core/test-services";

import { lifestatsPlugin } from "./index";
import { lifestatsRewards } from "./rewards";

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
afterEach(() => jest.useRealTimers());

async function setup() {
  const services = createTestServices();
  const host = new PluginHost([lifestatsPlugin], services, { onError: jest.fn() });
  await host.start();
  return host.contextFor("lifestats");
}

describe("lifestatsRewards", () => {
  it("is a valid contribution with no XP rules", () => {
    expect(lifestatsRewards.xp).toEqual([]);
    expect(() => validateRewards("lifestats", lifestatsRewards)).not.toThrow();
  });

  it("is quiet: rank trophies never show a banner (spec §2)", () => {
    expect(lifestatsRewards.quiet).toBe(true);
  });

  it("measures rank 1 everywhere on a fresh DB", async () => {
    const ctx = await setup();
    expect(await lifestatsRewards.measure(ctx)).toEqual({ bestRank: 1, minRank: 1 });
  });

  it("measures the best and the lowest rank", async () => {
    const ctx = await setup();
    for (let i = 0; i < 8; i++) {
      await ctx.db.run(
        "INSERT INTO lifestats_gains (key, stat_id, day, points, created_at) VALUES (?, 'body', ?, 30, 0)",
        [`k${i}`, shiftDay(TODAY, -i)],
      );
    }
    expect(await lifestatsRewards.measure(ctx)).toEqual({ bestRank: 3, minRank: 1 });
  });
});
