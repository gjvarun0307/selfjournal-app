import { render, screen } from "@testing-library/react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import type { PluginDefinition } from "@/core/plugins/types";
import { createTestServices } from "@/core/test-services";

import { gamificationSettled } from "../gamification-service";
import { gamificationPlugin } from "../index";
import { TrophyCaseScreen } from "./trophy-case-screen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

function fakePlugin(id: string, name: string, count: number, hiddenCount: number): PluginDefinition {
  const hidden = Array.from({ length: hiddenCount }, (_, i) => ({
    id: `${id}.secret${i}`, title: `Secret ${id}${i}`, description: "Shh.", icon: "🤫", tier: "gold" as const,
    hidden: true, measure: "secret", target: 1,
  }));
  return {
    id,
    name,
    description: name,
    icon: "x",
    rewards: {
      xp: [],
      achievements: [
        { id: `${id}.one`, title: "First page", description: "Do it once.", icon: "🥉", tier: "bronze", measure: "count", target: 1 },
        { id: `${id}.ten`, title: "Ten pages", description: "Do it ten times.", icon: "🥈", tier: "silver", measure: "count", target: 10 },
        ...hidden,
      ],
      measure: async () => ({ count }),
      platinum: { title: `${name} platinum`, description: "All of it.", icon: "💎" },
    },
  };
}

async function setup(plugins: PluginDefinition[]) {
  const core = createTestServices();
  const host = new PluginHost([...plugins, gamificationPlugin], core, { onError: jest.fn() });
  await host.start();
  await gamificationSettled();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ui = () => (
    <AppProvider boot={() => Promise.resolve(services)}>
      <TrophyCaseScreen />
    </AppProvider>
  );
  return { core, host, ui };
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 1, 12, 0), doNotFake: ["setTimeout", "setImmediate", "nextTick", "queueMicrotask"] });
});
afterEach(() => jest.useRealTimers());

describe("TrophyCaseScreen", () => {
  it("renders each plugin's group in plugin order with its earned count", async () => {
    const { ui } = await setup([fakePlugin("a", "Alpha", 1, 0), fakePlugin("b", "Beta", 0, 0)]);
    await render(ui());
    const headers = (await screen.findAllByRole("header")).map((h) => h.props.children);
    expect(headers).toEqual(["Alpha · 1 of 3", "Beta · 0 of 3"]);
  });

  it("puts platinum first in a group", async () => {
    const { ui } = await setup([fakePlugin("a", "Alpha", 0, 0)]);
    await render(ui());
    await screen.findByText("Alpha · 0 of 3");
    const labels = screen.getAllByLabelText(/,/).map((r) => r.props.accessibilityLabel);
    expect(labels[0]).toMatch(/^Alpha platinum, platinum/);
    expect(labels[1]).toMatch(/^First page/);
  });

  it("shows progress only for a locked trophy counted beyond one", async () => {
    const { ui } = await setup([fakePlugin("a", "Alpha", 0, 0)]);
    await render(ui());
    expect(await screen.findByText("0 / 10")).toBeTruthy();
    expect(screen.getByLabelText("First page, bronze, locked")).toBeTruthy();
    expect(screen.queryByText("0 / 1")).toBeNull();
  });

  it("floors and caps progress at the target", async () => {
    const { ui } = await setup([fakePlugin("a", "Alpha", 6.7, 0)]);
    await render(ui());
    expect(await screen.findByText("6 / 10")).toBeTruthy();
    expect(screen.getByLabelText("Ten pages, silver, 6 of 10")).toBeTruthy();
  });

  it("shows an earned trophy with its date and a spoken label", async () => {
    const { ui } = await setup([fakePlugin("a", "Alpha", 1, 0)]);
    await render(ui());
    expect(await screen.findByText(/^Earned /)).toBeTruthy();
    expect(screen.getByLabelText(/^First page, bronze, earned /)).toBeTruthy();
  });

  it("counts hidden locked trophies without naming them", async () => {
    const { ui } = await setup([fakePlugin("a", "Alpha", 0, 1), fakePlugin("b", "Beta", 0, 2)]);
    await render(ui());
    expect(await screen.findByText("1 hidden trophy")).toBeTruthy();
    expect(screen.getByText("2 hidden trophies")).toBeTruthy();
    expect(screen.queryByText(/Secret/)).toBeNull();
  });

  it("shows a removed achievement's unlock with its stored title", async () => {
    const { core, ui } = await setup([fakePlugin("a", "Alpha", 0, 0)]);
    await core.db.run(
      `INSERT INTO gamification_awards (key, kind, plugin_id, rule_id, xp, day, title, tier, icon, created_at)
       VALUES ('unlock:a.old', 'unlock', 'a', 'a.old', 20, '2026-11-03', 'Old trophy', 'bronze', '📜', 1)`,
    );
    await render(ui());
    expect(await screen.findByText("Old trophy")).toBeTruthy();
    expect(screen.getByLabelText("Old trophy, bronze, earned November 3")).toBeTruthy();
  });

  it("notes a turned-off plugin and counts only what it earned", async () => {
    const { core, host, ui } = await setup([fakePlugin("a", "Alpha", 0, 0)]);
    await core.db.run(
      `INSERT INTO gamification_awards (key, kind, plugin_id, rule_id, xp, day, title, tier, icon, created_at)
       VALUES ('unlock:a.one', 'unlock', 'a', 'a.one', 20, '2026-11-03', 'First page', 'bronze', '🥉', 1)`,
    );
    await host.setEnabled("a", false);
    await render(ui());
    expect(await screen.findByText("Alpha · 1 earned")).toBeTruthy();
    expect(screen.getByText("Turned off in Plugins")).toBeTruthy();
  });
});
