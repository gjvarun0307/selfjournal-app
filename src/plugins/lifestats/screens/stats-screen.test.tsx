import { Keyboard } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";

import { lifestatsPlugin } from "../index";
import { lifestatsSettled } from "../lifestats-service";
import { LifeStatsScreen } from "./stats-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${++mockId}` }));
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return { router: { push: jest.fn() }, useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
let mockLocked = false;
jest.mock("@/screens/lock", () => ({ useAppLock: () => ({ locked: mockLocked }) }));

async function setup() {
  const core = createTestServices();
  const host = new PluginHost([lifestatsPlugin], core, { onError: jest.fn() });
  await host.start();
  await lifestatsSettled();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const boot = () => Promise.resolve(services);
  const ui = () => (
    <AppProvider boot={boot}>
      <LifeStatsScreen />
    </AppProvider>
  );
  await render(ui());
  return { host, ui };
}

async function removeStat(label: RegExp, name: string) {
  await fireEvent.press(await screen.findByLabelText(label));
  await fireEvent.press(await screen.findByText("Remove"));
  expect(await screen.findByText(`Remove ${name}? Its points are kept if you bring it back.`)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Remove"));
  await waitFor(() => expect(screen.queryByLabelText(label)).toBeNull());
}

describe("LifeStatsScreen", () => {
  beforeEach(() => {
    mockLocked = false;
  });

  it("lists the shown stats with their rank and the footnote", async () => {
    await setup();
    expect(await screen.findByText("Discipline")).toBeTruthy();
    expect(screen.getAllByText("Rank 1")).toHaveLength(5);
    expect(screen.getByText(/Stats settle a little each day/)).toBeTruthy();
  });

  it("renames a stat", async () => {
    await setup();
    await fireEvent.press(await screen.findByLabelText(/^Body, rank 1, edit/));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Strength");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText("Strength")).toBeTruthy();
    expect(screen.queryByText("Body")).toBeNull();
  });

  it("keeps Save disabled for an empty name", async () => {
    await setup();
    await fireEvent.press(await screen.findByLabelText(/^Body, rank 1, edit/));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "   ");
    expect(screen.getByLabelText("Save").props.accessibilityState.disabled).toBe(true);
  });

  it("removes a stat after confirming, then offers it under Bring back", async () => {
    await setup();
    await removeStat(/^Craft, rank 1, edit/, "Craft");
    await fireEvent.press(screen.getByText("Add a stat"));
    expect(await screen.findByText("Removed stats")).toBeTruthy();
    expect(screen.getByText("Craft")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Bring back Craft"));
    expect(await screen.findByLabelText(/^Craft, rank 1, edit/)).toBeTruthy();
  });

  it("adds a new stat", async () => {
    await setup();
    await removeStat(/^Craft, rank 1, edit/, "Craft");
    await fireEvent.press(screen.getByText("Add a stat"));
    await fireEvent.changeText(await screen.findByLabelText("New stat name"), "Calm");
    await fireEvent.press(screen.getByLabelText("Add Calm"));
    expect(await screen.findByLabelText(/^Calm, rank 1, edit/)).toBeTruthy();
  });

  it("hides Remove at 3 stats and Add a stat at 6", async () => {
    await setup();
    expect(screen.queryByText("Add a stat")).toBeTruthy();
    await removeStat(/^Craft, rank 1, edit/, "Craft");
    await removeStat(/^Body, rank 1, edit/, "Body");
    await fireEvent.press(await screen.findByLabelText(/^Discipline, rank 1, edit/));
    expect(await screen.findByLabelText("Save")).toBeTruthy();
    expect(screen.queryByText("Remove")).toBeNull();
  });

  it("hides Add a stat with 6 shown", async () => {
    await setup();
    await fireEvent.press(await screen.findByText("Add a stat"));
    await fireEvent.changeText(await screen.findByLabelText("New stat name"), "Calm");
    await fireEvent.press(screen.getByLabelText("Add Calm"));
    await waitFor(() => expect(screen.queryByText("Add a stat")).toBeNull());
  });

  it("closes the sheets when the app locks", async () => {
    const { ui } = await setup();
    await fireEvent.press(await screen.findByLabelText(/^Body, rank 1, edit/));
    expect(await screen.findByLabelText("Name")).toBeTruthy();
    mockLocked = true;
    await screen.rerender(ui());
    await waitFor(() => expect(screen.queryByLabelText("Name")).toBeNull());
  });
});

describe("LifeStatsScreen feeds row", () => {
  it("closes the keyboard when the emoji button opens the emoji sheet", async () => {
    await setup();
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await fireEvent.press(await screen.findByLabelText(/^Body, rank 1, edit/));
    await fireEvent.press(await screen.findByLabelText(/^Emoji .*, change/));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("A few to start with")).toBeTruthy();
  });

  it("offers a yellow heart, not a red one, among the emoji shortcuts", async () => {
    await setup();
    await fireEvent.press(await screen.findByLabelText(/^Body, rank 1, edit/));
    await fireEvent.press(await screen.findByLabelText(/^Emoji .*, change/));
    await screen.findByText("A few to start with");
    expect(screen.queryByText("\u2764\uFE0F")).toBeNull();
    expect(screen.getAllByText("\u{1F49B}").length).toBeGreaterThan(0);
  });

  it("opens What feeds each stat", async () => {
    await setup();
    await fireEvent.press(await screen.findByText("What feeds each stat"));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    expect(require("expo-router").router.push).toHaveBeenCalledWith("/lifestats/feeds");
  });
});
