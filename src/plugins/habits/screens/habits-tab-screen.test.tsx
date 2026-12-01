import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { useState, type ComponentProps } from "react";
import { AppState, Modal, StyleSheet, type AppStateStatus } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { getHabitsService } from "../habits-service";
import { POOLS } from "../messages";
import type { Frequency, TimeOfDay } from "../types";
import { HabitsTabScreen, longDate } from "./habits-tab-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: (...args: unknown[]) => mockPush(...args) },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

let appStateListeners: ((s: AppStateStatus) => void)[] = [];

/** 17 Nov 2026 is a Tuesday. */
const at = (hour: number, minute = 0, date = 17) => jest.setSystemTime(new Date(2026, 10, date, hour, minute));
const TUE: DayKey = "2026-11-17";

async function setup(opts: { journal?: boolean } = {}) {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  if (opts.journal === false) await host.setEnabled("journal", false);
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ctx = host.contextFor("habits");
  const habits = getHabitsService(ctx);
  const boot = () => Promise.resolve(services);
  const add = (name: string, emoji: string, timeOfDay: TimeOfDay = "any", frequency: Frequency = { kind: "daily" }, startedOn = TUE) =>
    habits.create({
      name,
      emoji,
      tint: "sky",
      frequency,
      timeOfDay,
      tinyVersion: null,
      why: null,
      startedOn,
      reminderTimes: [],
    });
  const ui = (props: ComponentProps<typeof HabitsTabScreen> = {}) => (
    <AppProvider boot={boot}>
      <HabitsTabScreen {...props} />
    </AppProvider>
  );
  const view = (props: ComponentProps<typeof HabitsTabScreen> = {}) => render(ui(props));
  return { core, host, ctx, habits, add, view, ui };
}

/** The four habits from Task 3's todayView cases. */
async function fourHabits(add: Awaited<ReturnType<typeof setup>>["add"]) {
  const gym = await add("Gym", "🏋️", "morning");
  const water = await add("Water", "💧", "morning");
  const piano = await add("Piano", "🎹", "any");
  const teeth = await add("Teeth", "🪥", "evening");
  return { gym, water, piano, teeth };
}

const sectionTitles = () => screen.queryAllByTestId("section-title").map((n) => n.props.children);
const rowNames = () => screen.queryAllByTestId(/^habit-name-/).map((n) => n.props.children);
const opacityOf = (id: string) => StyleSheet.flatten(screen.getByTestId(`habit-row-${id}`).props.style).opacity ?? 1;
const isModal = (n: { type: unknown }) => n.type === "Modal" || n.type === "RCTModalHostView" || n.type === Modal;
const modals = () => [screen.root!, ...screen.root!.queryAll(() => true)].filter(isModal);

type Fiber = { memoizedProps?: { onPress?: unknown }; return: Fiber | null };
/**
 * The Pressable's own onPress. RNTL's `fireEvent.press` always awaits an act, so two of them can't
 * land in the same tick without overlapping acts; calling the handler twice in one act can.
 */
function pressHandlerOf(el: object): () => void {
  let f = (el as { unstable_fiber: Fiber | null }).unstable_fiber;
  while (f && typeof f.memoizedProps?.onPress !== "function") f = f.return;
  if (!f) throw new Error("No onPress above this element");
  return f.memoizedProps!.onPress as () => void;
}

async function becomeActive() {
  await act(async () => {
    for (const l of appStateListeners) l("active");
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  mockPush.mockClear();
  jest.mocked(Haptics.impactAsync).mockClear();
  appStateListeners = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, l) => {
    appStateListeners.push(l as (s: AppStateStatus) => void);
    return {
      remove: () => {
        appStateListeners = appStateListeners.filter((x) => x !== l);
      },
    } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("HabitsTabScreen: today's list", () => {
  it("at 08:00 shows This morning, Any time, Later today, with later rows faded", async () => {
    at(8);
    const { add, view } = await setup();
    const { gym, teeth } = await fourHabits(add);
    await view();

    expect(await screen.findByText("This morning")).toBeTruthy();
    expect(sectionTitles()).toEqual(["This morning", "Any time", "Later today"]);
    expect(rowNames()).toEqual(["Gym", "Water", "Piano", "Teeth"]);
    expect(opacityOf(teeth.id)).toBeLessThan(1);
    expect(opacityOf(gym.id)).toBe(1);
    expect(screen.getByText(longDate(TUE))).toBeTruthy();
  });

  it("at 21:00 shows This evening, Any time, Still open from earlier, and a collapsed Done fold", async () => {
    at(21);
    const { add, habits, view } = await setup();
    const { gym } = await fourHabits(add);
    await habits.check(gym.id, TUE);
    await view();

    expect(await screen.findByText("This evening")).toBeTruthy();
    expect(sectionTitles()).toEqual(["This evening", "Any time", "Still open from earlier"]);
    expect(rowNames()).toEqual(["Teeth", "Piano", "Water"]);
    expect(screen.getByText("Done today (1)")).toBeTruthy();
    expect(screen.queryByLabelText("Mark Gym not done")).toBeNull();

    await fireEvent.press(screen.getByText("Done today (1)"));
    expect(screen.getByLabelText("Mark Gym not done")).toBeTruthy();
  });

  it("folds weekday habits on their off day under Not planned today", async () => {
    at(9);
    const { add, view } = await setup();
    await add("Run", "🏃", "any", { kind: "weekdays", days: [1, 4] });
    await view();

    expect(await screen.findByText("Not planned today (1)")).toBeTruthy();
    expect(screen.queryByText("Run")).toBeNull();
    await fireEvent.press(screen.getByText("Not planned today (1)"));
    expect(screen.getByText("Run")).toBeTruthy();
    expect(screen.getByText("Mon · Thu")).toBeTruthy();
  });

  it("invites a first habit when there are none", async () => {
    at(9);
    const { view } = await setup();
    await view();

    expect(await screen.findByText("Nothing to track yet. Start with something small.")).toBeTruthy();
    const buttons = screen.getAllByLabelText("New habit");
    await fireEvent.press(buttons[buttons.length - 1]);
    expect(mockPush).toHaveBeenCalledWith("/habits/new");
  });

  it("says that's everything once all of today's habits are done", async () => {
    at(9);
    const { add, habits, view } = await setup();
    const piano = await add("Piano", "🎹");
    await habits.check(piano.id, TUE);
    await view();

    expect(await screen.findByText("That's everything for today.")).toBeTruthy();
    expect(screen.getByText("Done today (1)")).toBeTruthy();
  });

  it("links to New habit, All habits and a habit's page", async () => {
    at(9);
    const { add, view } = await setup();
    const piano = await add("Piano", "🎹");
    await view();

    await fireEvent.press(await screen.findByText("Piano"));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: "/habits/[id]", params: { id: piano.id } });
    await fireEvent.press(screen.getByLabelText("New habit"));
    expect(mockPush).toHaveBeenLastCalledWith("/habits/new");
    await fireEvent.press(screen.getByText("All habits"));
    expect(mockPush).toHaveBeenLastCalledWith("/habits/all");
  });

  it("follows the new day after midnight once the app is active again", async () => {
    at(23, 59);
    const { add, habits, view } = await setup();
    const teeth = await add("Teeth", "🪥", "evening");
    await habits.check(teeth.id, TUE);
    await view();
    expect(await screen.findByText("That's everything for today.")).toBeTruthy();
    expect(screen.getByText(longDate(TUE))).toBeTruthy();

    at(0, 1, 18);
    await becomeActive();

    expect(await screen.findByText(longDate("2026-11-18"))).toBeTruthy();
    expect(screen.queryByText(longDate(TUE))).toBeNull();
    expect(sectionTitles()).toEqual(["Later today"]);
    expect(screen.getByLabelText("Mark Teeth done")).toBeTruthy();
    expect(screen.queryByText(/^Done today/)).toBeNull();
  });
});

describe("HabitsTabScreen: the tick moment", () => {
  it("ticking Piano taps a haptic, shows the sheet with a question, and moves Piano into Done today", async () => {
    at(21);
    const { add, habits, view } = await setup();
    const piano = await add("Piano", "🎹");
    await add("Teeth", "🪥", "evening");
    await view();

    await fireEvent.press(await screen.findByLabelText("Mark Piano done"));

    expect(await screen.findByText("🎹 Piano · done today")).toBeTruthy();
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
    expect(screen.getByText("The first one. Here's to many more.")).toBeTruthy();
    expect(screen.getByTestId("journal-question").props.children).toMatch(/\?$/);
    expect(screen.getByLabelText("Write about it")).toBeTruthy();
    expect(screen.getByLabelText("Not now")).toBeTruthy();
    expect(modals()).toHaveLength(0);
    expect(await habits.totalDays(piano.id)).toBe(1);

    await fireEvent.press(screen.getByLabelText("Not now"));
    expect(screen.queryByText("🎹 Piano · done today")).toBeNull();
    expect(screen.getByText("Done today (1)")).toBeTruthy();
    expect(rowNames()).toEqual(["Teeth"]);
  });

  it("hides the list from screen readers while the tick sheet is open", async () => {
    at(21);
    const { add, view } = await setup();
    await add("Piano", "🎹");
    await view();
    const list = () => screen.getByTestId("habits-list", { includeHiddenElements: true });
    expect(list().props.importantForAccessibility).toBe("auto");

    await fireEvent.press(await screen.findByLabelText("Mark Piano done"));
    await screen.findByText("🎹 Piano · done today");
    expect(list().props.importantForAccessibility).toBe("no-hide-descendants");

    await fireEvent.press(screen.getByLabelText("Not now"));
    expect(list().props.importantForAccessibility).toBe("auto");
  });

  it("two quick presses on the circle check once and show one sheet", async () => {
    at(21);
    const { add, habits, view } = await setup();
    const piano = await add("Piano", "🎹");
    await view();
    const check = jest.spyOn(habits, "check");

    const press = pressHandlerOf(await screen.findByLabelText("Mark Piano done"));
    await act(async () => {
      press();
      press();
    });

    expect(await screen.findByText("🎹 Piano · done today")).toBeTruthy();
    expect(check).toHaveBeenCalledTimes(1);
    expect(await habits.totalDays(piano.id)).toBe(1);
    expect(screen.getAllByText("🎹 Piano · done today")).toHaveLength(1);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it("Write about it opens a linked Habit win entry that returns to the tab", async () => {
    at(21);
    const { add, view } = await setup();
    const piano = await add("Piano", "🎹");
    await view();

    await fireEvent.press(await screen.findByLabelText("Mark Piano done"));
    const question = (await screen.findByTestId("journal-question")).props.children as string;
    await fireEvent.press(screen.getByLabelText("Write about it"));

    expect(mockPush).toHaveBeenCalledTimes(1);
    const href = mockPush.mock.calls[0][0] as { pathname: string; params: Record<string, string> };
    expect(href.pathname).toBe("/journal/edit");
    expect(href.params).toMatchObject({ typeId: "habits.win", day: TUE, prompt: question, returnTo: "/habits" });
    expect(JSON.parse(href.params.prefill)).toEqual({ habit: "Piano" });
    expect(JSON.parse(href.params.link)).toEqual({ pluginId: "habits", refId: piano.id, label: "Piano", emoji: "🎹" });
    expect(screen.queryByText("🎹 Piano · done today")).toBeNull();
  });

  it("doesn't ask when today already has an entry linked to the habit", async () => {
    at(21);
    const { add, habits, view } = await setup();
    const piano = await add("Piano", "🎹");
    await habits.indexLink({
      entryId: "e1",
      day: TUE,
      links: [{ pluginId: "habits", refId: piano.id, label: "Piano", emoji: "🎹" }],
    });
    await view();

    await fireEvent.press(await screen.findByLabelText("Mark Piano done"));
    expect(await screen.findByText("🎹 Piano · done today")).toBeTruthy();
    expect(screen.queryByTestId("journal-question")).toBeNull();
    expect(screen.queryByLabelText("Write about it")).toBeNull();
  });

  it("with Journal off: no question or buttons, and the sheet closes itself after 4 s", async () => {
    at(21);
    const { add, view } = await setup({ journal: false });
    await add("Piano", "🎹");
    await view();

    await fireEvent.press(await screen.findByLabelText("Mark Piano done"));
    expect(await screen.findByText("🎹 Piano · done today")).toBeTruthy();
    expect(screen.queryByTestId("journal-question")).toBeNull();
    expect(screen.queryByLabelText("Write about it")).toBeNull();
    expect(screen.queryByLabelText("Not now")).toBeNull();

    await act(async () => {
      jest.advanceTimersByTime(3900);
    });
    expect(screen.getByText("🎹 Piano · done today")).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(screen.queryByText("🎹 Piano · done today")).toBeNull();
  });

  it("with Journal off, a tap on the sheet closes it", async () => {
    at(21);
    const { add, view } = await setup({ journal: false });
    await add("Piano", "🎹");
    await view();

    await fireEvent.press(await screen.findByLabelText("Mark Piano done"));
    await fireEvent.press(await screen.findByText("🎹 Piano · done today"));
    expect(screen.queryByText("🎹 Piano · done today")).toBeNull();
  });

  it("a weekly(1) tick says the goal is reached; the next day the habit is still listed as 1 × a week", async () => {
    at(21);
    const { add, view } = await setup();
    await add("Swim", "🏊", "any", { kind: "weekly", target: 1 });
    await view();
    expect(await screen.findByText("0 of 1 this week")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("Mark Swim done"));
    expect(await screen.findByText("Weekly goal reached · 1 of 1")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Not now"));

    at(9, 0, 18);
    await becomeActive();
    expect(await screen.findByText(longDate("2026-11-18"))).toBeTruthy();
    expect(sectionTitles()).toEqual(["Any time"]);
    expect(rowNames()).toEqual(["Swim"]);
    expect(screen.getByText("1 × a week")).toBeTruthy();
  });

  it("a daily tick shows no weekly pill", async () => {
    at(21);
    const { add, view } = await setup();
    await add("Piano", "🎹");
    await view();
    await fireEvent.press(await screen.findByLabelText("Mark Piano done"));
    expect(await screen.findByText("🎹 Piano · done today")).toBeTruthy();
    expect(screen.queryByText(/Weekly goal reached/)).toBeNull();
  });

  it("an anniversary is shown once and remembered in plugin settings", async () => {
    at(21);
    const { add, ctx, habits, view } = await setup();
    const piano = await add("Piano", "🎹", "any", { kind: "daily" }, "2026-10-17");
    await view();

    await fireEvent.press(await screen.findByLabelText("Mark Piano done"));
    expect(await screen.findByText("One month since you started Piano.")).toBeTruthy();
    expect(JSON.parse((await ctx.settings.get(`anniv.${piano.id}`)) ?? "[]")).toEqual(["1m"]);
    await fireEvent.press(screen.getByLabelText("Not now"));

    await act(async () => {
      await habits.uncheck(piano.id, TUE);
    });
    await fireEvent.press(await screen.findByLabelText("Mark Piano done"));
    expect(await screen.findByText("🎹 Piano · done today")).toBeTruthy();
    expect(screen.queryByText("One month since you started Piano.")).toBeNull();
  });

  it("unticking from the Done fold removes the check and shows no sheet", async () => {
    at(21);
    const { add, habits, view } = await setup();
    const piano = await add("Piano", "🎹");
    await habits.check(piano.id, TUE);
    await view();

    await fireEvent.press(await screen.findByText("Done today (1)"));
    await fireEvent.press(screen.getByLabelText("Mark Piano not done"));

    expect(await screen.findByLabelText("Mark Piano done")).toBeTruthy();
    expect(await habits.totalDays(piano.id)).toBe(0);
    expect(screen.queryByText("🎹 Piano · done today")).toBeNull();
    expect(screen.queryByText(/^Done today/)).toBeNull();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });
});

describe("HabitsTabScreen: the starting prompt", () => {
  it("shows once for started=<id>, clears the param, and Write about it starts the habit's story", async () => {
    at(9);
    const { add, view } = await setup();
    const piano = await add("Piano", "🎹");
    const consumed = jest.fn();
    await view({ started: piano.id, onStartedShown: consumed });

    expect(await screen.findByText("🎹 Piano · starts today")).toBeTruthy();
    expect(screen.getByText("Want to write a few words about starting?")).toBeTruthy();
    expect(screen.getByText("What made you want to begin? It becomes the first page of this habit's story.")).toBeTruthy();
    expect(consumed).toHaveBeenCalledTimes(1);
    expect(modals()).toEqual([]);

    await fireEvent.press(screen.getByLabelText("Write about it"));
    expect(mockPush).toHaveBeenCalledTimes(1);
    const href = mockPush.mock.calls[0][0] as { pathname: string; params: Record<string, string> };
    expect(href.pathname).toBe("/journal/edit");
    expect(href.params).toMatchObject({ typeId: "habits.win", day: TUE, returnTo: `/habits/${piano.id}` });
    const starting = POOLS.starting.map((line) => line({ name: "Piano", emoji: "🎹" }));
    expect(starting).toContain(href.params.prompt);
    expect(JSON.parse(href.params.prefill)).toEqual({ habit: "Piano" });
    expect(JSON.parse(href.params.link)).toEqual({ pluginId: "habits", refId: piano.id, label: "Piano", emoji: "🎹" });
    expect(screen.queryByText("🎹 Piano · starts today")).toBeNull();
  });

  it("still shows when the route clears the param straight away", async () => {
    at(9);
    const { add, ui } = await setup();
    const piano = await add("Piano", "🎹");
    function Route() {
      const [started, setStarted] = useState<string | undefined>(piano.id);
      return <>{ui({ started, onStartedShown: () => setStarted(undefined) })}</>;
    }
    await render(<Route />);
    expect(await screen.findByText("🎹 Piano · starts today")).toBeTruthy();
  });

  it("Not now closes it and nothing more is asked", async () => {
    at(9);
    const { add, view, ui } = await setup();
    const piano = await add("Piano", "🎹");
    const consumed = jest.fn();
    const v = await view({ started: piano.id, onStartedShown: consumed });
    await fireEvent.press(await screen.findByLabelText("Not now"));
    expect(screen.queryByText("🎹 Piano · starts today")).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();

    // Even if the param lingers for a render, the same id isn't asked about twice.
    await v.rerender(ui({ started: piano.id, onStartedShown: consumed }));
    await act(async () => undefined);
    expect(screen.queryByText("🎹 Piano · starts today")).toBeNull();
    expect(consumed).toHaveBeenCalledTimes(1);
  });

  it("for a backdated start, reads 'started <date>' and doesn't ask about the day it began", async () => {
    at(9);
    jest.spyOn(Math, "random").mockReturnValue(0.9999999999);
    const { add, view } = await setup();
    const piano = await add("Piano", "🎹", "any", { kind: "daily" }, "2026-11-02");
    await view({ started: piano.id });
    expect(await screen.findByText("🎹 Piano · started Nov 2")).toBeTruthy();
    expect(screen.queryByText("🎹 Piano · starts today")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Write about it"));
    const href = mockPush.mock.calls[0][0] as { params: Record<string, string> };
    expect(href.params.prompt).not.toMatch(/day it began/);
    expect(POOLS.starting.map((line) => line({ name: "Piano", emoji: "🎹" }))).toContain(href.params.prompt);
  });

  it("a habit started today may get the day-it-began line", async () => {
    at(9);
    jest.spyOn(Math, "random").mockReturnValue(0.9999999999);
    const { add, view } = await setup();
    const piano = await add("Piano", "🎹");
    await view({ started: piano.id });
    expect(await screen.findByText("🎹 Piano · starts today")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Write about it"));
    const href = mockPush.mock.calls[0][0] as { params: Record<string, string> };
    expect(href.params.prompt).toBe("Anything you'd like to remember about today, the day it began?");
  });

  it("with Journal off, no starting prompt", async () => {
    at(9);
    const { add, view } = await setup({ journal: false });
    const piano = await add("Piano", "🎹");
    const consumed = jest.fn();
    await view({ started: piano.id, onStartedShown: consumed });
    expect(await screen.findByText("Piano")).toBeTruthy();
    expect(screen.queryByText("🎹 Piano · starts today")).toBeNull();
    expect(consumed).toHaveBeenCalledTimes(1);
  });
});
