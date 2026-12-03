import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { statAction } from "@/core/lifestats/types";
import { PluginHost } from "@/core/plugins/host";
import type { PluginDefinition } from "@/core/plugins/types";
import { createTestServices } from "@/core/test-services";

import { lifestatsPlugin } from "../index";
import { getLifeStatsService, lifestatsSettled } from "../lifestats-service";
import { FeedsScreen } from "./feeds-screen";

declare module "@/core/events/types" {
  interface AppEvents {
    "fa.did": { id: string; day: DayKey };
    "fb.did": { id: string; day: DayKey };
  }
}

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${++mockId}` }));
let mockLocked = false;
jest.mock("@/screens/lock", () => ({ useAppLock: () => ({ locked: mockLocked }) }));

function fake(id: string, name: string, event: "fa.did" | "fb.did", targets: [string, string, boolean?][]): PluginDefinition {
  return {
    id,
    name,
    description: "",
    icon: "x",
    lifeStats: {
      actions: [statAction({ id: `${id}.did`, event, points: 10, target: () => "t", key: (p) => p.id, day: (p) => p.day })],
      targets: async () =>
        targets.map(([tid, label, archived]) => ({ actionId: `${id}.did`, id: tid, label, emoji: "•", archived })),
    },
  };
}

async function setup(disableB = false) {
  const core = createTestServices();
  const host = new PluginHost(
    [
      fake("fa", "Alpha", "fa.did", [["one", "Run", false], ["two", "Read", false], ["old", "Old one", true]]),
      fake("fb", "Beta", "fb.did", [["x", "Beta thing"]]),
      lifestatsPlugin,
    ],
    core,
    { onError: jest.fn() },
  );
  await host.start();
  if (disableB) await host.setEnabled("fb", false);
  await lifestatsSettled();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ui = () => (
    <AppProvider boot={() => Promise.resolve(services)}>
      <FeedsScreen />
    </AppProvider>
  );
  await render(ui());
  const svc = getLifeStatsService(host.contextFor("lifestats"));
  return { host, svc, ui };
}

describe("FeedsScreen", () => {
  beforeEach(() => {
    mockLocked = false;
  });

  it("groups rows by enabled source, skipping archived targets and turned-off sources", async () => {
    await setup(true);
    expect(await screen.findByText("Each tick, clean day or entry adds points to the stats it feeds.")).toBeTruthy();
    expect(await screen.findByText("Alpha")).toBeTruthy();
    expect(screen.getByText("Run")).toBeTruthy();
    expect(screen.getByText("Read")).toBeTruthy();
    expect(screen.queryByText("Old one")).toBeNull();
    expect(screen.queryByText("Beta")).toBeNull();
    expect(screen.queryByText("Beta thing")).toBeNull();
    expect(screen.getAllByText("Nothing yet").length).toBe(2);
  });

  it("toggling a stat saves the mapping", async () => {
    const { svc } = await setup();
    await fireEvent.press(await screen.findByLabelText(/^Run, feeds/));
    expect(await screen.findByText("Run feeds…")).toBeTruthy();
    await fireEvent(screen.getByLabelText("Body"), "valueChange", true);
    await waitFor(async () =>
      expect((await svc.mappings()).find((m) => m.targetId === "one")?.statIds).toEqual(["body"]),
    );
    await fireEvent(screen.getByLabelText("Mind"), "valueChange", true);
    await waitFor(async () =>
      expect((await svc.mappings()).find((m) => m.targetId === "one")?.statIds).toEqual(["body", "mind"]),
    );
    expect(screen.getByLabelText("Heart").props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText("Up to two")).toBeTruthy();
    await fireEvent(screen.getByLabelText("Body"), "valueChange", false);
    await waitFor(async () =>
      expect((await svc.mappings()).find((m) => m.targetId === "one")?.statIds).toEqual(["mind"]),
    );
  });

  it("does not show a removed stat's chip", async () => {
    const { svc } = await setup();
    await act(async () => {
      await svc.setMapping("fa.did", "one", ["body", "craft"]);
      await svc.remove("craft");
    });
    const row = await screen.findByLabelText(/^Run, feeds Body$/);
    expect(within(row).getByText("💪 Body")).toBeTruthy();
    expect(within(row).queryByText(/Craft/)).toBeNull();
  });

  it("two quick toggles both stick", async () => {
    const { svc } = await setup();
    await fireEvent.press(await screen.findByLabelText(/^Run, feeds/));
    await screen.findByText("Run feeds…");
    const body = screen.getByLabelText("Body");
    const mind = screen.getByLabelText("Mind");
    // Both fire in one act, before either save can finish.
    await act(async () => {
      body.props.onChange({ nativeEvent: { value: true } });
      mind.props.onChange({ nativeEvent: { value: true } });
    });
    await waitFor(async () =>
      expect((await svc.mappings()).find((m) => m.targetId === "one")?.statIds).toEqual(["body", "mind"]),
    );
    expect(screen.getByLabelText("Body").props.value).toBe(true);
  });

  it("closes the sheet when the app locks", async () => {
    const { ui } = await setup();
    await fireEvent.press(await screen.findByLabelText(/^Run, feeds/));
    expect(await screen.findByText("Run feeds…")).toBeTruthy();
    mockLocked = true;
    await screen.rerender(ui());
    await waitFor(() => expect(screen.queryByText("Run feeds…")).toBeNull());
  });
});
