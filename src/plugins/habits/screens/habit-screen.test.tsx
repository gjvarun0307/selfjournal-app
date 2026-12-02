import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AppState, Modal, type AppStateStatus } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { shiftDay, type DayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { getJournalService } from "@/plugins/journal/journal-service";

import { getHabitsService } from "../habits-service";
import type { Frequency, HabitInput } from "../types";
import { HabitScreen } from "./habit-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
const mockTitle = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: {
      push: (...a: unknown[]) => mockRouter.push(...a),
      back: (...a: unknown[]) => mockRouter.back(...a),
      replace: (...a: unknown[]) => mockRouter.replace(...a),
    },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
    Stack: { Screen: ({ options }: { options: { title: string } }) => (mockTitle(options.title), null) },
  };
});

let mockLocked = false;
jest.mock("@/screens/lock", () => ({
  useAppLock: () => ({ locked: mockLocked, withSystemPrompt: <T,>(p: () => Promise<T>) => p() }),
}));

interface DateDialogProps {
  initialDate?: string | null;
  onDateSelected?: (d: Date) => void;
  onDismissRequest: () => void;
}
const mockDialogs: { date?: DateDialogProps } = {};
jest.mock("@expo/ui/jetpack-compose", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Host: ({ children }: { children: ReactNode }) => children,
    DatePickerDialog: (p: DateDialogProps) => {
      mockDialogs.date = p;
      return <Text>date-dialog</Text>;
    },
  };
});

/** Friday 13 November 2026, noon. */
const TODAY: DayKey = "2026-11-13";
const YESTERDAY: DayKey = "2026-11-12";
const picked = (day: DayKey) => new Date(`${day}T00:00:00Z`);

async function setup(opts: { journal?: boolean } = {}) {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const habits = getHabitsService(host.contextFor("habits"));
  const journal = getJournalService(host.contextFor("journal"), (id) => host.entryType(id));
  const add = (over: Partial<HabitInput> = {}) =>
    habits.create({
      name: "Piano",
      emoji: "🎹",
      tint: "sage",
      frequency: { kind: "daily" } as Frequency,
      timeOfDay: "any",
      tinyVersion: null,
      why: null,
      startedOn: "2026-11-01",
      reminderTimes: [],
      ...over,
    });
  const write = async (habitId: string, day: DayKey) =>
    journal.create({
      day,
      typeId: "habits.win",
      fields: { habit: "Piano" },
      photoIds: [],
      links: [{ pluginId: "habits", refId: habitId, label: "Piano", emoji: "🎹" }],
    });
  const boot = () => Promise.resolve(services);
  const ui = (id: string) => (
    <AppProvider boot={boot}>
      <HabitScreen id={id} />
    </AppProvider>
  );
  const view = async (id: string) => {
    if (opts.journal === false) await host.setEnabled("journal", false);
    await render(ui(id));
    await screen.findByText("Days done");
  };
  return { host, habits, journal, add, write, view, ui };
}

const isModal = (n: { type: unknown }) => n.type === "Modal" || n.type === "RCTModalHostView" || n.type === Modal;
const modals = () => [screen.root!, ...screen.root!.queryAll(() => true)].filter(isModal);
const disabled = (label: string) => screen.getByLabelText(label).props.accessibilityState?.disabled === true;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 10, 13, 12, 0));
  jest.clearAllMocks();
  mockLocked = false;
  delete mockDialogs.date;
  jest.spyOn(AppState, "addEventListener").mockImplementation(
    (_t, _l: (s: AppStateStatus) => void) => ({ remove: jest.fn() }) as unknown as ReturnType<typeof AppState.addEventListener>,
  );
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("HabitScreen", () => {
  it("shows the header, tiny line, why and the tiles: 31 days done and 5 weekly goals reached", async () => {
    const { habits, add, view } = await setup();
    const h = await add({
      frequency: { kind: "weekly", target: 1 },
      startedOn: "2026-10-12",
      tinyVersion: "5 minutes",
      why: "It calms me down.",
    });
    // Mon 12 Oct .. Wed 11 Nov: 31 days over 5 weeks.
    for (let d = "2026-10-12"; d <= "2026-11-11"; d = shiftDay(d, 1)) await habits.check(h.id, d);
    await view(h.id);

    expect(await screen.findByLabelText("Days done, 31")).toBeTruthy();
    expect(screen.getByLabelText("Weekly goals reached, 5")).toBeTruthy();
    expect(screen.getByText("Since Oct 12 · Once a week · Any time")).toBeTruthy();
    expect(screen.getByText("Tiny version: 5 minutes. On busy days, that counts.")).toBeTruthy();
    expect(screen.getByText("It calms me down.")).toBeTruthy();
    expect(mockTitle).toHaveBeenLastCalledWith("Piano");
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/miss/i);
  });

  it("shows no weekly tile for a daily habit", async () => {
    const { add, view } = await setup();
    const h = await add();
    await view(h.id);
    expect(await screen.findByLabelText("Days done, 0")).toBeTruthy();
    expect(screen.queryByText("Weekly goals reached")).toBeNull();
    expect(screen.getByText("Since Nov 1 · Every day · Any time")).toBeTruthy();
  });

  it("pressing a blue day opens the newest of its two entries", async () => {
    const { habits, add, write, view } = await setup();
    const h = await add();
    await habits.check(h.id, "2026-11-10");
    await write(h.id, "2026-11-10");
    jest.setSystemTime(new Date(2026, 10, 13, 12, 5));
    const newer = await write(h.id, "2026-11-10");
    await view(h.id);

    await fireEvent.press(await screen.findByLabelText("November 10, done, has a journal entry"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/journal/[id]", params: { id: newer.id } });
  });

  it("the day sheet's Unmark removes the check", async () => {
    const { habits, add, view } = await setup();
    const h = await add();
    await habits.check(h.id, "2026-11-11");
    await view(h.id);

    await fireEvent.press(await screen.findByLabelText("November 11, done"));
    await fireEvent.press(screen.getByLabelText("Unmark"));

    expect(await habits.checkDays(h.id, "2026-11-01", TODAY)).toEqual([]);
    expect(await screen.findByLabelText("November 11")).toBeTruthy();
    expect(modals()).toEqual([]);
  });

  it("the day sheet's Mark done checks a past day without a celebration", async () => {
    const { habits, add, view } = await setup();
    const h = await add();
    await view(h.id);

    await fireEvent.press(await screen.findByLabelText("November 9"));
    await fireEvent.press(screen.getByLabelText("Mark done"));

    expect(await habits.checkDays(h.id, "2026-11-01", TODAY)).toEqual(["2026-11-09"]);
    expect(await screen.findByLabelText("November 9, done", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByLabelText("Unmark")).toBeTruthy();
    expect(screen.queryByText(/first one/)).toBeNull();
  });

  it("a long-press on a day with an entry opens its sheet instead of the entry", async () => {
    const { habits, add, write, view } = await setup();
    const h = await add();
    await habits.check(h.id, "2026-11-10");
    await write(h.id, "2026-11-10");
    await view(h.id);

    await fireEvent(await screen.findByLabelText("November 10, done, has a journal entry"), "longPress");
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Unmark")).toBeTruthy();
    expect(screen.queryByLabelText("Write about this day")).toBeNull();
  });

  it("Write about today shows only when done today without a linked entry", async () => {
    const { habits, add, write, view } = await setup();
    const h = await add();
    await view(h.id);
    expect(screen.queryByLabelText("Write about today")).toBeNull();

    await act(async () => {
      await habits.check(h.id, TODAY);
    });
    await fireEvent.press(await screen.findByLabelText("Write about today"));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: "/journal/edit",
      params: expect.objectContaining({
        typeId: "habits.win",
        day: TODAY,
        prefill: JSON.stringify({ habit: "Piano" }),
        link: JSON.stringify({ pluginId: "habits", refId: h.id, label: "Piano", emoji: "🎹" }),
        prompt: expect.any(String),
        returnTo: `/habits/${h.id}`,
      }),
    });

    await act(async () => {
      await write(h.id, TODAY);
    });
    expect(await screen.findByLabelText("November 13, done, has a journal entry, today")).toBeTruthy();
    expect(screen.queryByLabelText("Write about today")).toBeNull();
  });

  it("with Journal off: no Write about today, and a done-with-entry day is labelled done only", async () => {
    const { habits, add, write, view } = await setup({ journal: false });
    const h = await add();
    await habits.check(h.id, TODAY);
    await habits.check(h.id, "2026-11-10");
    await write(h.id, "2026-11-10");
    await view(h.id);

    expect(await screen.findByLabelText("November 10, done")).toBeTruthy();
    expect(screen.queryByLabelText("Write about today")).toBeNull();
    expect(screen.queryByText("Journal entry")).toBeNull();

    await fireEvent.press(screen.getByLabelText("November 10, done"));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Unmark")).toBeTruthy();
    expect(screen.queryByLabelText("Write about this day")).toBeNull();
  });

  it("Delete asks first, then removes the habit and goes back", async () => {
    const { habits, add, view } = await setup();
    const h = await add();
    await view(h.id);

    await fireEvent.press(screen.getByLabelText("Delete"));
    expect(
      screen.getByText("Delete Piano? Its days and pauses go too. Journal entries about it stay in your journal."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Keep it"));
    expect(await habits.get(h.id)).not.toBeNull();

    await fireEvent.press(screen.getByLabelText("Delete"));
    await fireEvent.press(screen.getByLabelText("Delete"));
    expect(await habits.get(h.id)).toBeNull();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("Delete still goes back when the habit's leftover settings can't be cleared", async () => {
    const { host, habits, add, view } = await setup();
    const h = await add();
    await view(h.id);
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(host.contextFor("habits").settings, "delete").mockRejectedValueOnce(new Error("disk"));

    await fireEvent.press(screen.getByLabelText("Delete"));
    await fireEvent.press(screen.getByLabelText("Delete"));
    expect(await habits.get(h.id)).toBeNull();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("Edit opens the form; Archive and Unarchive flip the habit", async () => {
    const { habits, add, view } = await setup();
    const h = await add();
    await view(h.id);

    await fireEvent.press(screen.getByLabelText("Edit"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/habits/[id]/edit", params: { id: h.id } });

    await fireEvent.press(screen.getByLabelText("Archive"));
    expect((await habits.get(h.id))?.archivedAt).not.toBeNull();
    await fireEvent.press(await screen.findByLabelText("Unarchive"));
    expect((await habits.get(h.id))?.archivedAt).toBeNull();
    expect(await screen.findByLabelText("Archive")).toBeTruthy();
  });

  it("Resume ends the current pause yesterday", async () => {
    const { habits, add, view } = await setup();
    const h = await add();
    await habits.addPause(h.id, "2026-11-10", null);
    await view(h.id);

    expect(await screen.findByText("Paused since Nov 10")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Resume"));

    expect(await habits.pauses(h.id)).toEqual([expect.objectContaining({ from: "2026-11-10", until: YESTERDAY })]);
    expect(screen.queryByText("Paused since Nov 10")).toBeNull();
  });

  it("Resume on a pause that started today removes it", async () => {
    const { habits, add, view } = await setup();
    const h = await add();
    await habits.addPause(h.id, TODAY, null);
    await view(h.id);

    await fireEvent.press(await screen.findByLabelText("Resume"));
    expect(await habits.pauses(h.id)).toEqual([]);
  });

  it("Pause… saves a range picked in the date dialogs and lists it with Remove", async () => {
    const { habits, add, view } = await setup();
    const h = await add();
    await view(h.id);

    await fireEvent.press(screen.getByLabelText("Pause…"));
    expect(screen.getByText("Until I resume")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^From/));
    await act(async () => mockDialogs.date!.onDateSelected!(picked("2026-11-02")));
    await fireEvent.press(screen.getByLabelText(/^Until/));
    await act(async () => mockDialogs.date!.onDateSelected!(picked("2026-11-04")));
    await fireEvent.press(screen.getByLabelText("Save"));

    expect(await habits.pauses(h.id)).toEqual([expect.objectContaining({ from: "2026-11-02", until: "2026-11-04" })]);
    expect(await screen.findByLabelText("November 3, paused")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("Pause…"));
    await fireEvent.press(screen.getByLabelText("Remove the pause Nov 2 – Nov 4"));
    expect(await habits.pauses(h.id)).toEqual([]);
    expect(modals()).toEqual([]);
  });

  it("closes the day sheet and the date dialog when the app locks", async () => {
    const { add, view, ui } = await setup();
    const h = await add();
    await view(h.id);

    await fireEvent.press(screen.getByLabelText("Pause…"));
    await fireEvent.press(screen.getByLabelText(/^From/));
    expect(screen.getByText("date-dialog")).toBeTruthy();

    mockLocked = true;
    await act(async () => screen.rerender(ui(h.id)));
    expect(screen.queryByText("date-dialog")).toBeNull();
    expect(screen.queryByLabelText("Save")).toBeNull();

    mockLocked = false;
    await act(async () => screen.rerender(ui(h.id)));
    await fireEvent.press(screen.getByLabelText("November 9"));
    expect(screen.getByLabelText("Mark done")).toBeTruthy();
    mockLocked = true;
    await act(async () => screen.rerender(ui(h.id)));
    expect(screen.queryByLabelText("Mark done")).toBeNull();
  });

  it("months go back to the start month and not past the current one", async () => {
    const { add, view } = await setup();
    const h = await add({ startedOn: "2026-10-12" });
    await view(h.id);

    expect(screen.getByText("November 2026")).toBeTruthy();
    expect(disabled("Next month")).toBe(true);
    expect(disabled("Previous month")).toBe(false);

    await fireEvent.press(screen.getByLabelText("Previous month"));
    expect(await screen.findByText("October 2026")).toBeTruthy();
    expect(disabled("Previous month")).toBe(true);
    expect(disabled("Next month")).toBe(false);
    expect(screen.getByLabelText("October 12")).toBeTruthy();
  });
});
