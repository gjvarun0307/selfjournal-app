import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { MeScreen } from "./me-screen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ui = () => (
    <AppProvider boot={() => Promise.resolve(services)}>
      <MeScreen />
    </AppProvider>
  );
  return { host, ui };
}

describe("MeScreen", () => {
  it("shows Gamification's section, then Settings", async () => {
    const { ui } = await setup();
    await render(ui());
    expect(await screen.findByText("Level 1")).toBeTruthy();
    fireEvent.press(screen.getByText("Settings"));
    expect(router.push).toHaveBeenCalledWith("/settings");
  });

  it("with Gamification off shows only Settings", async () => {
    const { host, ui } = await setup();
    await host.setEnabled("gamification", false);
    await render(ui());
    expect(await screen.findByText("Settings")).toBeTruthy();
    expect(screen.queryByText(/Level/)).toBeNull();
    expect(screen.queryByText(/Coming/)).toBeNull();
  });

  it("follows a live Gamification switch without a restart", async () => {
    const { host, ui } = await setup();
    await render(ui());
    expect(await screen.findByText("Level 1")).toBeTruthy();
    await act(() => host.setEnabled("gamification", false));
    expect(screen.queryByText(/Level/)).toBeNull();
    expect(screen.getByText("Settings")).toBeTruthy();
    await act(() => host.setEnabled("gamification", true));
    expect(await screen.findByText("Level 1")).toBeTruthy();
  });
});
