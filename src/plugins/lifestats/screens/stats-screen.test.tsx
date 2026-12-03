import { render, screen } from "@testing-library/react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";

import { lifestatsPlugin } from "../index";
import { lifestatsSettled } from "../lifestats-service";
import { LifeStatsScreen } from "./stats-screen";

jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid-1" }));
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return { router: { push: jest.fn() }, useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});

describe("LifeStatsScreen", () => {
  it("lists the shown stats with their rank", async () => {
    const core = createTestServices();
    const host = new PluginHost([lifestatsPlugin], core, { onError: jest.fn() });
    await host.start();
    await lifestatsSettled();
    const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
    await render(
      <AppProvider boot={() => Promise.resolve(services)}>
        <LifeStatsScreen />
      </AppProvider>,
    );
    expect(await screen.findByText("Discipline")).toBeTruthy();
    expect(screen.getAllByText("Rank 1")).toHaveLength(5);
  });
});
