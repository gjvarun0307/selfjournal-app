import { fireEvent, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { getHabitsService } from "../habits-service";
import { AllHabitsScreen } from "./all-habits-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: (...a: unknown[]) => mockPush(...a) },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 10, 13, 12, 0));
  mockPush.mockClear();
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation(() => ({ remove: jest.fn() }) as unknown as ReturnType<typeof AppState.addEventListener>);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("AllHabitsScreen", () => {
  it("lists Active (paused ones tagged) then Archived, and a row opens the habit", async () => {
    const core = createTestServices();
    const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
    await host.start();
    const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
    const habits = getHabitsService(host.contextFor("habits"));
    const add = (name: string) =>
      habits.create({
        name,
        emoji: "🎹",
        tint: "sky",
        frequency: { kind: "daily" },
        timeOfDay: "any",
        tinyVersion: null,
        why: null,
        startedOn: "2026-11-01",
        reminderTimes: [],
      });
    const piano = await add("Piano");
    const walk = await add("Walk");
    const old = await add("Old");
    await habits.addPause(walk.id, "2026-11-10", null);
    await habits.setArchived(old.id, true);

    await render(
      <AppProvider boot={() => Promise.resolve(services)}>
        <AllHabitsScreen />
      </AppProvider>,
    );

    expect(await screen.findByText("Active")).toBeTruthy();
    const order = screen.getAllByRole("header").map((n) => n.props.children);
    expect(order).toEqual(["Active", "Archived"]);
    expect(screen.getByLabelText("Piano")).toBeTruthy();
    expect(screen.getByLabelText("Walk, paused")).toBeTruthy();
    expect(screen.getByLabelText("Old")).toBeTruthy();
    expect(screen.getAllByText("Paused")).toHaveLength(1);

    await fireEvent.press(screen.getByLabelText("Piano"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/habits/[id]", params: { id: piano.id } });
  });
});
