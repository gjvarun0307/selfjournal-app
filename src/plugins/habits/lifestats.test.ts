jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { getHabitsService } from "./habits-service";
import { habitStatHint, habitsLifeStats } from "./lifestats";

describe("habitStatHint", () => {
  it.each([
    ["Drink a glass of water", "💧", "body"],
    ["Read a few pages", "📖", "mind"],
    ["Practise an instrument", "🎵", "craft"],
    ["Call a friend", "📞", "heart"],
    ["Brush teeth at night", "🪥", "discipline"],
    ["Thread", "🧵", "discipline"],
    ["Lift", "🏋️", "body"],
    ["Evening RUN", "⭐", "body"],
    ["Code", "⭐", "craft"],
  ])("%s %s -> %s", (name, emoji, hint) => {
    expect(habitStatHint(name, emoji)).toBe(hint);
  });
});

describe("habitsLifeStats", () => {
  it("lists non-deleted habits with a hint and archived flag", async () => {
    const services = createTestServices();
    const host = new PluginHost(ALL_PLUGINS, services, { onError: jest.fn() });
    await host.start();
    const ctx = host.contextFor("habits");
    const svc = getHabitsService(ctx);
    const h = await svc.create({
      name: "Read", emoji: "📖", tint: "sage", frequency: { kind: "daily" }, timeOfDay: "any",
      tinyVersion: null, why: null, startedOn: "2026-11-01", reminderTimes: [],
    });
    expect(await habitsLifeStats.targets(ctx)).toEqual([
      { actionId: "habits.tick", id: h.id, label: "Read", emoji: "📖", hint: "mind", archived: false },
    ]);
    await services.db.run("UPDATE habits SET archived_at = 1 WHERE id = ?", [h.id]);
    expect((await habitsLifeStats.targets(ctx))[0].archived).toBe(true);
  });
});
