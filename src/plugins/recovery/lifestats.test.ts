jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { recoveryLifeStats } from "./lifestats";
import { getRecoveryService } from "./recovery-service";

describe("recoveryLifeStats", () => {
  it("lists behaviours with the discipline hint", async () => {
    const services = createTestServices();
    const host = new PluginHost(ALL_PLUGINS, services, { onError: jest.fn() });
    await host.start();
    const ctx = host.contextFor("recovery");
    const b = await getRecoveryService(ctx).create({
      name: "Alcohol", emoji: "🍷", startedOn: "2026-11-20", history: null, wins: [],
    });
    expect(await recoveryLifeStats.targets(ctx)).toEqual([
      { actionId: "recovery.cleanDay", id: b.id, label: "Alcohol", emoji: "🍷", hint: "discipline", archived: false },
    ]);
  });
});
