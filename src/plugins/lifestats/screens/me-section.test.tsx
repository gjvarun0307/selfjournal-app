import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { gamificationPlugin } from "@/plugins/gamification";

import { lifestatsPlugin } from "../index";
import { lifestatsSettled } from "../lifestats-service";
import { LifeStatsMeSection } from "./me-section";

jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid-1" }));
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 2, 12, 0), doNotFake: ["setTimeout", "setImmediate", "nextTick", "queueMicrotask"] });
  jest.mocked(router.push).mockClear();
});
afterEach(() => jest.useRealTimers());

async function setup() {
  const core = createTestServices();
  const host = new PluginHost([gamificationPlugin, lifestatsPlugin], core, { onError: jest.fn() });
  await host.start();
  await lifestatsSettled();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  // Six days of 30 points on `stat` (the daily cap): 180 points, rank 3.
  const gain = async (stat: string) => {
    for (let d = 1; d <= 6; d++) {
      await core.db.run("INSERT INTO lifestats_gains (key, stat_id, day, points, created_at) VALUES (?, ?, ?, 30, 0)", [`k${d}`, stat, `2026-12-0${d}`]);
    }
  };
  const ui = () => (
    <AppProvider boot={() => Promise.resolve(services)}>
      <LifeStatsMeSection />
    </AppProvider>
  );
  return { host, gain, ui, core };
}

describe("LifeStatsMeSection", () => {
  it("shows each stat with its rank", async () => {
    const { gain, ui } = await setup();
    await gain("body");
    await render(ui());
    expect(await screen.findByText("Life stats")).toBeTruthy();
    expect(screen.getByText("Grows with what you do, and settles when you rest.")).toBeTruthy();
    expect(screen.getByText("Body")).toBeTruthy();
    expect(screen.getByText("Rank 3")).toBeTruthy();
    expect(screen.getByLabelText("Body, rank 3")).toBeTruthy();
  });

  it("leaves a removed stat out", async () => {
    const { core, ui } = await setup();
    await core.db.run("UPDATE lifestats_stats SET removed_at = 1 WHERE id = 'craft'");
    await render(ui());
    expect(await screen.findByText("Body")).toBeTruthy();
    expect(screen.queryByText("Craft")).toBeNull();
  });

  it("has a Life stats heading and per-stat rank labels outside the open button", async () => {
    const { ui } = await setup();
    await render(ui());
    expect(await screen.findByRole("header", { name: "Life stats" })).toBeTruthy();
    expect(screen.queryByLabelText("Life stats, open")).toBeNull();
    expect(screen.getByLabelText("Body, rank 1")).toBeTruthy();
  });

  it("opens Life stats from its own button", async () => {
    const { ui } = await setup();
    await render(ui());
    fireEvent.press(await screen.findByRole("button", { name: "Open Life stats" }));
    expect(router.push).toHaveBeenCalledWith("/lifestats");
  });

  it("is listed after Gamification, and only while Life stats is on", async () => {
    const { host } = await setup();
    expect(host.meSections(["gamification", "lifestats"]).map((s) => s.pluginId)).toEqual(["gamification", "lifestats"]);
    expect(host.meSections(["gamification"]).map((s) => s.pluginId)).toEqual(["gamification"]);
  });
});
