import { fireEvent, render, screen } from "@testing-library/react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { parseNewEntryParams } from "@/core/entry-links";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { habitsEntryTypes } from "../entry-types";
import { getHabitsService } from "../habits-service";
import { POOLS } from "../messages";
import type { HabitInput } from "../types";
import { NOTHING_TICKED_COPY, WinPickerScreen } from "./win-picker-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  router: { replace: (...a: unknown[]) => mockReplace(...a), push: jest.fn(), back: jest.fn() },
}));

const DAY = "2026-11-10";

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const habits = getHabitsService(host.contextFor("habits"));
  const add = (name: string, emoji: string, over: Partial<HabitInput> = {}) =>
    habits.create({
      name,
      emoji,
      tint: "sky",
      frequency: { kind: "daily" },
      timeOfDay: "any",
      tinyVersion: null,
      why: null,
      startedOn: "2026-11-01",
      reminderTimes: [],
      ...over,
    });
  const view = async () =>
    render(
      <AppProvider boot={() => Promise.resolve(services)}>
        <WinPickerScreen day={DAY} />
      </AppProvider>,
    );
  return { habits, add, view };
}

const questions = POOLS.journalQuestion.map((l) => l({ name: "Piano", emoji: "🎹" }));

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 10, 13, 12, 0));
  mockReplace.mockClear();
});
afterEach(() => jest.useRealTimers());

describe("WinPickerScreen", () => {
  it("Habit win starts at this screen from Journal's type picker", () => {
    expect(habitsEntryTypes.find((t) => t.id === "habits.win")?.startRoute).toBe("/habits/win");
  });

  it("lists only the habits done that day", async () => {
    const { habits, add, view } = await setup();
    const piano = await add("Piano", "🎹");
    await add("Walk", "🚶");
    await habits.check(piano.id, DAY);
    await view();

    expect(await screen.findByText("Which habit is this about?")).toBeTruthy();
    expect(screen.getByLabelText("Piano")).toBeTruthy();
    expect(screen.queryByLabelText("Walk")).toBeNull();
    expect(screen.queryByText(NOTHING_TICKED_COPY)).toBeNull();
  });

  it("with nothing ticked that day, says so and lists every active habit", async () => {
    const { habits, add, view } = await setup();
    await add("Piano", "🎹");
    await add("Walk", "🚶");
    const old = await add("Old", "📦");
    await habits.setArchived(old.id, true);
    await view();

    expect(await screen.findByText(NOTHING_TICKED_COPY)).toBeTruthy();
    expect(NOTHING_TICKED_COPY).toBe("Nothing was ticked that day. Pick any habit:");
    expect(screen.getByLabelText("Piano")).toBeTruthy();
    expect(screen.getByLabelText("Walk")).toBeTruthy();
    expect(screen.queryByLabelText("Old")).toBeNull();
  });

  it("picking one replaces this screen with the editor, carrying the link and a question", async () => {
    const { habits, add, view } = await setup();
    const piano = await add("Piano", "🎹");
    await habits.check(piano.id, DAY);
    await view();

    await fireEvent.press(await screen.findByLabelText("Piano"));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    const href = mockReplace.mock.calls[0][0] as { pathname: string; params: Record<string, string> };
    expect(href.pathname).toBe("/journal/edit");
    const p = parseNewEntryParams(href.params);
    expect(p).toEqual({
      typeId: "habits.win",
      day: DAY,
      prefill: { habit: "Piano" },
      link: { pluginId: "habits", refId: piano.id, label: "Piano", emoji: "🎹" },
      prompt: expect.any(String),
    });
    expect(questions).toContain(p!.prompt);
    expect(href.params.returnTo).toBeUndefined();
  });
});
