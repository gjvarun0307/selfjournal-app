import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Linking, Modal, StyleSheet } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { dayKey, shiftDay, type DayKey } from "@/core/days/days";
import type { Notifier, PermissionState } from "@/core/notifications/types";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { tokens } from "@/theme/tokens";

import { getHabitsService } from "../habits-service";
import { DENIED_NOTE, HabitFormScreen, NAME_NEEDED, NewHabitScreen, type FormMode } from "./habit-form-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

type PreventCallback = (e: { data: { action: unknown } }) => void;
const mockRouter = { push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() };
const mockDispatch = jest.fn();
const mockDisable = jest.fn();
const mockPrevent: { enabled: boolean; callback?: PreventCallback } = { enabled: false };
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
  router: {
    push: (...a: unknown[]) => mockRouter.push(...a),
    back: (...a: unknown[]) => mockRouter.back(...a),
    dismissTo: (...a: unknown[]) => mockRouter.dismissTo(...a),
  },
  useNavigation: () => ({ dispatch: (...a: unknown[]) => mockDispatch(...a) }),
  usePreventRemove: (enabled: boolean, callback?: PreventCallback) => {
    mockPrevent.enabled = enabled;
    mockPrevent.callback = callback;
    return mockDisable;
  },
}));

let mockLocked = false;
jest.mock("@/screens/lock", () => ({
  useAppLock: () => ({ locked: mockLocked, withSystemPrompt: <T,>(p: () => Promise<T>) => p() }),
}));

interface DateDialogProps {
  initialDate?: string | null;
  selectableDates?: { start?: Date; end?: Date };
  onDateSelected?: (d: Date) => void;
  onDismissRequest: () => void;
}
interface TimeDialogProps {
  onDateSelected?: (d: Date) => void;
  onDismissRequest: () => void;
}
const mockDialogs: { date?: DateDialogProps; time?: TimeDialogProps } = {};
jest.mock("@expo/ui/jetpack-compose", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Host: ({ children }: { children: ReactNode }) => children,
    TimePickerDialog: (p: TimeDialogProps) => {
      mockDialogs.time = p;
      return <Text>time-dialog</Text>;
    },
    DatePickerDialog: (p: DateDialogProps) => {
      mockDialogs.date = p;
      return <Text>date-dialog</Text>;
    },
  };
});

const BACK = { type: "GO_BACK" };

function fakeNotifier(initial: PermissionState, afterRequest: PermissionState = initial) {
  const n = {
    state: initial,
    permission: jest.fn(async (): Promise<PermissionState> => n.state),
    request: jest.fn(async (): Promise<PermissionState> => {
      n.state = afterRequest;
      return n.state;
    }),
    scheduleDaily: jest.fn().mockResolvedValue(undefined),
    cancel: jest.fn().mockResolvedValue(undefined),
    scheduleAt: jest.fn().mockResolvedValue(undefined),
    cancelByPrefix: jest.fn().mockResolvedValue(undefined),
    scheduleManyAt: jest.fn().mockResolvedValue(undefined),
    scheduledIds: jest.fn().mockResolvedValue([]),
  } satisfies Notifier & { state: PermissionState };
  return n;
}

async function setup(opts: { permission?: PermissionState; afterRequest?: PermissionState; journal?: boolean } = {}) {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  if (opts.journal === false) await host.setEnabled("journal", false);
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const habits = getHabitsService(host.contextFor("habits"));
  const notifier = fakeNotifier(opts.permission ?? "granted", opts.afterRequest);
  const boot = () => Promise.resolve(services);
  const wrap = (node: ReactNode) => <AppProvider boot={boot}>{node}</AppProvider>;
  const form = (mode: FormMode) => wrap(<HabitFormScreen mode={mode} notifier={notifier} />);
  return { core, host, habits, notifier, wrap, form };
}

const today = (): DayKey => dayKey(new Date());
/** What the Material date dialog reports: the picked day at UTC midnight. */
const picked = (day: DayKey) => new Date(`${day}T00:00:00Z`);

const nameInput = () => screen.getByLabelText("Name");
const selected = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.selected === true;
const isModal = (n: { type: unknown }) => n.type === "Modal" || n.type === "RCTModalHostView" || n.type === Modal;
const modals = () => [screen.root!, ...screen.root!.queryAll(() => true)].filter(isModal);

async function attemptLeave() {
  await act(async () => {
    if (mockPrevent.enabled) mockPrevent.callback?.({ data: { action: BACK } });
    else mockDispatch(BACK);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLocked = false;
  mockDialogs.date = undefined;
  mockDialogs.time = undefined;
  mockPrevent.enabled = false;
  mockPrevent.callback = undefined;
  mockDisable.mockImplementation(() => {
    mockPrevent.enabled = false;
  });
});

describe("NewHabitScreen", () => {
  it("picking the 'Read a few pages' starter prefills the form", async () => {
    const { wrap, notifier } = await setup();
    await render(wrap(<NewHabitScreen notifier={notifier} />));

    expect(await screen.findByText("Make my own")).toBeTruthy();
    expect(screen.getByText("Drink a glass of water")).toBeTruthy();
    await fireEvent.press(screen.getByText("Read a few pages"));

    expect((await screen.findByLabelText("Name")).props.value).toBe("Read a few pages");
    expect(screen.getByTestId("form-emoji").props.children).toBe("📖");
    expect(selected("freq-daily")).toBe(true);
    expect(selected("time-evening")).toBe(true);
    expect(screen.getByLabelText("Tiny version").props.value).toBe("One page");
    expect(selected("tint-sage")).toBe(true);
    expect(screen.getByText("Start this habit")).toBeTruthy();
    // A starter's own values aren't changes: leaving now doesn't ask.
    expect(mockPrevent.enabled).toBe(false);
  });

  it("'Make my own' starts with the defaults", async () => {
    const { wrap, notifier } = await setup();
    await render(wrap(<NewHabitScreen notifier={notifier} />));
    await fireEvent.press(await screen.findByText("Make my own"));

    expect((await screen.findByLabelText("Name")).props.value).toBe("");
    expect(screen.getByTestId("form-emoji").props.children).toBe("✨");
    expect(selected("freq-daily")).toBe(true);
    expect(selected("time-any")).toBe(true);
    expect(selected("tint-sage")).toBe(true);
    expect(screen.getByLabelText(/^Started, /).props.accessibilityLabel).toBe("Started, Today");
    expect(screen.getByText("Off")).toBeTruthy();
    expect(screen.getByText("Reminders never name the habit.")).toBeTruthy();
  });
});

describe("HabitFormScreen: new", () => {
  it("Save with a blank name shows the needed line in caution and creates nothing", async () => {
    const { habits, form } = await setup();
    await render(form({ kind: "new" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "   ");
    await fireEvent.press(screen.getByText("Start this habit"));

    const line = screen.getByText(NAME_NEEDED);
    expect(NAME_NEEDED).toBe("This one's needed to save.");
    expect(StyleSheet.flatten(line.props.style).color).toBe(tokens.light.caution);
    expect(await habits.list()).toEqual([]);
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it("creates Piano 4 × a week, Any time, with a chosen emoji, then sends the tab started=<id>", async () => {
    const { habits, form } = await setup();
    await render(form({ kind: "new" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Piano");

    await fireEvent.press(screen.getByLabelText("Change emoji"));
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "🎹");
    await fireEvent.press(screen.getByLabelText("Use this"));
    expect(screen.getByTestId("form-emoji").props.children).toBe("🎹");

    await fireEvent.press(screen.getByTestId("freq-weekly"));
    expect(screen.getByTestId("freq-weekly-label").props.children).toBe("3 × a week");
    await fireEvent.press(screen.getByLabelText("One more time a week"));
    expect(screen.getByTestId("freq-weekly-label").props.children).toBe("4 × a week");
    await fireEvent.changeText(screen.getByLabelText("Why it matters to you"), "Music\nis calm");
    await fireEvent.press(screen.getByTestId("tint-lilac"));

    // The live preview follows the form. (It repeats the form, so screen readers skip it.)
    const previewText = (id: string) => screen.getByTestId(id, { includeHiddenElements: true }).props.children;
    expect(previewText("habit-name-preview")).toBe("Piano");
    const previewRow = screen.getByTestId("habit-row-preview", { includeHiddenElements: true });
    expect(within(previewRow).getByText("4 × a week", { includeHiddenElements: true })).toBeTruthy();

    await fireEvent.press(screen.getByText("Start this habit"));

    const [h] = await habits.list();
    expect(h).toMatchObject({
      name: "Piano",
      emoji: "🎹",
      frequency: { kind: "weekly", target: 4 },
      timeOfDay: "any",
      tint: "lilac",
      why: "Music\nis calm",
      tinyVersion: null,
      startedOn: today(),
      reminderTimes: [],
    });
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: "/habits", params: { started: h.id } });
    expect(mockPrevent.enabled).toBe(false);
  });

  it("with Journal off, goes back to the tab without the starting prompt", async () => {
    const { habits, form } = await setup({ journal: false });
    await render(form({ kind: "new" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Piano");
    await fireEvent.press(screen.getByText("Start this habit"));
    expect(await habits.list()).toHaveLength(1);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/habits");
  });

  it("specific days keep at least one day", async () => {
    const { habits, form } = await setup();
    await render(form({ kind: "new" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Gym");
    await fireEvent.press(screen.getByTestId("freq-weekdays"));
    for (const d of ["Tue", "Wed", "Thu", "Fri"]) await fireEvent.press(screen.getByLabelText(d));
    // Monday is the last one on: it stays on.
    await fireEvent.press(screen.getByLabelText("Mon"));
    expect(screen.getByLabelText("Mon").props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByLabelText("Sat"));
    await fireEvent.press(screen.getByText("Start this habit"));
    expect((await habits.list())[0].frequency).toEqual({ kind: "weekdays", days: [1, 6] });
  });

  it("the Started dialog can't go past today, and a picked day is saved", async () => {
    const { habits, form } = await setup();
    await render(form({ kind: "new" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Walk");
    await fireEvent.press(screen.getByLabelText("Started, Today"));
    expect(screen.getByText("date-dialog")).toBeTruthy();
    expect(dayKey(mockDialogs.date!.selectableDates!.end!)).toBe(today());
    expect(mockDialogs.date!.initialDate).toBe(`${today()}T00:00:00.000Z`);

    const tenAgo = shiftDay(today(), -10);
    await act(async () => mockDialogs.date!.onDateSelected!(picked(tenAgo)));
    expect(screen.queryByText("date-dialog")).toBeNull();
    await fireEvent.press(screen.getByText("Start this habit"));
    expect((await habits.list())[0].startedOn).toBe(tenAgo);
  });
});

describe("HabitFormScreen: edit", () => {
  async function withHabit(opts: Parameters<typeof setup>[0] = {}) {
    const s = await setup(opts);
    const h = await s.habits.create({
      name: "Piano",
      emoji: "🎹",
      tint: "sky",
      frequency: { kind: "daily" },
      timeOfDay: "evening",
      tinyVersion: "5 minutes",
      why: null,
      startedOn: shiftDay(today(), -20),
      reminderTimes: ["20:00"],
    });
    return { ...s, h };
  }

  it("loads the habit and saves a rename through update", async () => {
    const { habits, form, h } = await withHabit();
    const update = jest.spyOn(habits, "update");
    await render(form({ kind: "edit", id: h.id }));
    expect((await screen.findByLabelText("Name")).props.value).toBe("Piano");
    expect(selected("time-evening")).toBe(true);
    expect(screen.getByLabelText(/^Remove the reminder at /)).toBeTruthy();

    await fireEvent.changeText(nameInput(), "Keys");
    await fireEvent.press(screen.getByText("Save"));

    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toBe(h.id);
    expect(await habits.get(h.id)).toMatchObject({ name: "Keys", emoji: "🎹", reminderTimes: ["20:00"], tinyVersion: "5 minutes" });
    expect(mockRouter.back).toHaveBeenCalled();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it("Started can't be set after the earliest check", async () => {
    const { habits, form, h } = await withHabit();
    const earliest = shiftDay(today(), -5);
    await habits.check(h.id, shiftDay(today(), -2));
    await habits.check(h.id, earliest);
    await render(form({ kind: "edit", id: h.id }));
    await screen.findByLabelText("Name");

    await fireEvent.press(screen.getByLabelText(/^Started, /));
    expect(dayKey(mockDialogs.date!.selectableDates!.end!)).toBe(earliest);

    // Even if the dialog let a later day through, Started stops at the earliest check.
    await act(async () => mockDialogs.date!.onDateSelected!(picked(shiftDay(today(), -1))));
    await fireEvent.press(screen.getByText("Save"));
    expect((await habits.get(h.id))!.startedOn).toBe(earliest);
  });
});

describe("HabitFormScreen: reminders", () => {
  it("adds and removes times; with permission granted it doesn't ask", async () => {
    const { habits, form, notifier } = await setup();
    await render(form({ kind: "new" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Stretch");
    await fireEvent.press(screen.getByLabelText("Add a time"));
    expect(screen.getByText("time-dialog")).toBeTruthy();
    await act(async () => mockDialogs.time!.onDateSelected!(new Date(2026, 0, 1, 7, 30)));
    expect(screen.queryByText("time-dialog")).toBeNull();
    expect(screen.queryByText("Off")).toBeNull();
    expect(notifier.request).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText("Add a time"));
    await act(async () => mockDialogs.time!.onDateSelected!(new Date(2026, 0, 1, 21, 5)));
    expect(screen.getAllByLabelText(/^Remove the reminder at /)).toHaveLength(2);
    await fireEvent.press(screen.getAllByLabelText(/^Remove the reminder at /)[1]);

    await fireEvent.press(screen.getByText("Start this habit"));
    expect((await habits.list())[0].reminderTimes).toEqual(["07:30"]);
  });

  it("asks for permission on the first time when it's undetermined", async () => {
    const { form, notifier } = await setup({ permission: "undetermined", afterRequest: "granted" });
    await render(form({ kind: "new" }));
    await fireEvent.press(await screen.findByLabelText("Add a time"));
    await act(async () => mockDialogs.time!.onDateSelected!(new Date(2026, 0, 1, 8, 0)));
    expect(notifier.request).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(DENIED_NOTE)).toBeNull();
  });

  it("with notifications denied, adding a time shows the turned-off note and opens phone settings", async () => {
    const open = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
    const { form } = await setup({ permission: "denied" });
    await render(form({ kind: "new" }));
    expect(screen.queryByText(DENIED_NOTE)).toBeNull();
    await fireEvent.press(await screen.findByLabelText("Add a time"));
    await act(async () => mockDialogs.time!.onDateSelected!(new Date(2026, 0, 1, 8, 0)));

    expect(DENIED_NOTE).toBe("Notifications are turned off for SelfJournal in your phone's settings.");
    expect(screen.getByText(DENIED_NOTE)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Open phone settings"));
    expect(open).toHaveBeenCalled();
    open.mockRestore();
  });
});

describe("HabitFormScreen: lock and leaving", () => {
  it("locking closes an open time dialog, and the typed name is still there after unlocking", async () => {
    const { form } = await setup();
    const view = await render(form({ kind: "new" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Piano");
    await fireEvent.press(screen.getByLabelText("Add a time"));
    expect(screen.getByText("time-dialog")).toBeTruthy();

    mockLocked = true;
    await view.rerender(form({ kind: "new" }));
    expect(screen.queryByText("time-dialog")).toBeNull();

    mockLocked = false;
    await view.rerender(form({ kind: "new" }));
    expect(screen.queryByText("time-dialog")).toBeNull();
    expect(nameInput().props.value).toBe("Piano");
  });

  it("locking closes an open date dialog", async () => {
    const { form } = await setup();
    const view = await render(form({ kind: "new" }));
    await fireEvent.press(await screen.findByLabelText("Started, Today"));
    expect(screen.getByText("date-dialog")).toBeTruthy();
    mockLocked = true;
    await view.rerender(form({ kind: "new" }));
    expect(screen.queryByText("date-dialog")).toBeNull();
  });

  it("leaving with changes asks first; Keep editing stays, Leave goes", async () => {
    const { form } = await setup();
    await render(form({ kind: "new" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Piano");

    await attemptLeave();
    expect(screen.getByText("Leave without saving?")).toBeTruthy();
    expect(mockDispatch).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Keep editing"));
    expect(screen.queryByText("Leave without saving?")).toBeNull();
    expect(nameInput().props.value).toBe("Piano");

    await attemptLeave();
    await fireEvent.press(screen.getByLabelText("Leave"));
    expect(mockDispatch).toHaveBeenCalledWith(BACK);
  });

  it("the fields and the bottom bar sit inside the keyboard-avoiding form", async () => {
    const { form } = await setup();
    await render(form({ kind: "new" }));
    const root = within(await screen.findByTestId("keyboard-form"));
    expect(root.getByLabelText("Why it matters to you")).toBeTruthy();
    expect(root.getByText("Start this habit")).toBeTruthy();
  });

  it("leaving without changes doesn't ask", async () => {
    const { form } = await setup();
    await render(form({ kind: "new" }));
    await screen.findByLabelText("Name");
    await attemptLeave();
    expect(screen.queryByText("Leave without saving?")).toBeNull();
    expect(mockDispatch).toHaveBeenCalledWith(BACK);
  });

  it("never puts a Modal in the tree", async () => {
    const { form } = await setup();
    await render(form({ kind: "new" }));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Piano");
    await fireEvent.press(screen.getByLabelText("Change emoji"));
    expect(screen.getByLabelText("Emoji")).toBeTruthy();
    expect(screen.getByLabelText("Use 🌱")).toBeTruthy(); // the Habits starter shortcuts
    await fireEvent.press(screen.getByLabelText("Use this"));
    await attemptLeave();
    expect(screen.getByText("Leave without saving?")).toBeTruthy();
    expect(modals()).toEqual([]);
  });
});
