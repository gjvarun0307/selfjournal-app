import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import type { DayKey } from "@/core/days/days";
import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import type { PluginDefinition } from "@/core/plugins/types";
import { xpRule, type Tier } from "@/core/rewards/types";
import { createTestServices } from "@/core/test-services";

import { gamificationSettled } from "../gamification-service";
import { gamificationPlugin } from "../index";
import { GamificationMeSection } from "./me-section";

declare module "@/core/events/types" {
  interface AppEvents {
    "me.done": { id: string; day: DayKey };
  }
}

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

/** A plugin with one XP rule and no achievements, so nothing unlocks on its own. */
const fake: PluginDefinition = {
  id: "f",
  name: "Fake",
  description: "Fake",
  icon: "x",
  rewards: {
    xp: [xpRule({ id: "f.done", event: "me.done", xp: 10, key: (p) => p.id, day: (p) => p.day })],
    achievements: [],
    measure: async () => ({}),
  },
};

async function setup() {
  const core = createTestServices();
  const host = new PluginHost([fake, gamificationPlugin], core, { onError: jest.fn() });
  await host.start();
  await gamificationSettled();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  let n = 0;
  const award = (row: { kind: "xp" | "unlock"; xp: number; day: string; title?: string; tier?: Tier; icon?: string }) =>
    core.db.run(
      `INSERT INTO gamification_awards (key, kind, plugin_id, rule_id, xp, day, title, tier, icon, created_at)
       VALUES (?, ?, 'f', ?, ?, ?, ?, ?, ?, ?)`,
      [`${row.kind}:${++n}`, row.kind, `f.r${n}`, row.xp, row.day, row.title ?? null, row.tier ?? null, row.icon ?? null, n],
    );
  const ui = () => (
    <AppProvider boot={() => Promise.resolve(services)}>
      <GamificationMeSection />
    </AppProvider>
  );
  const emit = async (id: string) => {
    await host.contextFor("f").bus.emit("me.done", { id, day: "2026-12-01" });
    await gamificationSettled();
  };
  return { award, ui, emit };
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 1, 12, 0), doNotFake: ["setTimeout", "setImmediate", "nextTick", "queueMicrotask"] });
  jest.mocked(router.push).mockClear();
});
afterEach(() => jest.useRealTimers());

describe("GamificationMeSection", () => {
  it("shows the level and the XP still to go to the next one", async () => {
    const { award, ui } = await setup();
    await award({ kind: "xp", xp: 60, day: "2026-12-01" });
    await render(ui());
    expect(await screen.findByText("Level 2")).toBeTruthy();
    expect(screen.getByText("10 / 100 XP to level 3")).toBeTruthy();
    const bar = screen.getByRole("progressbar");
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 10 });
  });

  it("lists recent trophies newest first, with tier and date", async () => {
    const { award, ui } = await setup();
    await award({ kind: "unlock", xp: 20, day: "2026-11-03", title: "First page", tier: "bronze", icon: "✍️" });
    await award({ kind: "unlock", xp: 50, day: "2026-11-20", title: "Ten ticks", tier: "silver", icon: "✅" });
    await render(ui());
    expect(await screen.findByText("Recent trophies")).toBeTruthy();
    const rows = screen.getAllByLabelText(/^(First page|Ten ticks),/).map((r) => r.props.accessibilityLabel);
    expect(rows).toEqual(["Ten ticks, Silver, Nov 20", "First page, Bronze, Nov 3"]);
    expect(screen.getByText("Nov 3")).toBeTruthy();
    expect(screen.getByText("Silver")).toBeTruthy();
    expect(screen.queryByText("Your first trophy is close.")).toBeNull();
  });

  it("shows only the three newest trophies and counts every one in the trophy case row", async () => {
    const { award, ui } = await setup();
    for (const title of ["One", "Two", "Three", "Four"]) {
      await award({ kind: "unlock", xp: 20, day: "2026-11-03", title, tier: "bronze", icon: "🏅" });
    }
    await render(ui());
    expect(await screen.findByText("Four")).toBeTruthy();
    expect(screen.getByText("Two")).toBeTruthy();
    expect(screen.queryByText("One")).toBeNull();
    expect(screen.getByText("Trophy case · 4 earned")).toBeTruthy();
  });

  it("says the first trophy is close when there are none", async () => {
    const { ui } = await setup();
    await render(ui());
    expect(await screen.findByText("Your first trophy is close.")).toBeTruthy();
    expect(screen.getByText("Level 1")).toBeTruthy();
    expect(screen.getByText("0 / 50 XP to level 2")).toBeTruthy();
  });

  it("opens the trophy case", async () => {
    const { ui } = await setup();
    await render(ui());
    fireEvent.press(await screen.findByRole("button", { name: "Trophy case · 0 earned" }));
    expect(router.push).toHaveBeenCalledWith("/gamification/trophies");
  });

  it("refreshes after an award", async () => {
    const { ui, emit } = await setup();
    await render(ui());
    expect(await screen.findByText("0 / 50 XP to level 2")).toBeTruthy();
    await act(() => emit("a"));
    expect(await screen.findByText("10 / 50 XP to level 2")).toBeTruthy();
  });
});
