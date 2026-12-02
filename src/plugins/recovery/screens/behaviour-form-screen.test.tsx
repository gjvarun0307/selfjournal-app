import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Modal, StyleSheet } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { dayKey, shiftDay, type DayKey } from "@/core/days/days";
import { writeReminderSetting } from "@/core/notifications/reminder-setting";
import type { Notifier, PermissionState } from "@/core/notifications/types";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { tokens } from "@/theme/tokens";

import { getRecoveryService } from "../recovery-service";
import type { BehaviourInput } from "../types";
import { BehaviourFormScreen, LEAVE_MESSAGE, NAME_NEEDED } from "./behaviour-form-screen";
import { AMOUNT_NEEDED_DAY } from "./wins-editor";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));
jest.mock("@/core/locale", () => ({ currencySymbol: () => "₹" }));

type PreventCallback = (e: { data: { action: unknown } }) => void;
const mockRouter = { replace: jest.fn(), back: jest.fn() };
const mockDispatch = jest.fn();
const mockDisable = jest.fn();
const mockPrevent: { enabled: boolean; callback?: PreventCallback } = { enabled: false };
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
  router: {
    replace: (...a: unknown[]) => mockRouter.replace(...a),
    back: (...a: unknown[]) => mockRouter.back(...a),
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

function fakeNotifier(initial: PermissionState) {
  return {
    permission: jest.fn(async (): Promise<PermissionState> => initial),
    request: jest.fn(async (): Promise<PermissionState> => "granted"),
    scheduleDaily: jest.fn().mockResolvedValue(undefined),
    cancel: jest.fn().mockResolvedValue(undefined),
    scheduleAt: jest.fn().mockResolvedValue(undefined),
    cancelByPrefix: jest.fn().mockResolvedValue(undefined),
    scheduleManyAt: jest.fn().mockResolvedValue(undefined),
    scheduledIds: jest.fn().mockResolvedValue([]),
  } satisfies Notifier;
}

async function setup(opts: { permission?: PermissionState } = {}) {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const ctx = host.contextFor("recovery");
  const svc = getRecoveryService(ctx);
  const notifier = fakeNotifier(opts.permission ?? "undetermined");
  const boot = () => Promise.resolve(services);
  const form = (id?: string) => (
    <AppProvider boot={boot}>
      <BehaviourFormScreen id={id} notifier={notifier} />
    </AppProvider>
  );
  return { ctx, svc, notifier, form };
}

const today = (): DayKey => dayKey(new Date());
/** What the Material date dialog reports: the picked day at UTC midnight. */
const picked = (day: DayKey) => new Date(`${day}T00:00:00Z`);
const nameInput = () => screen.getByLabelText("Name");
const selected = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.selected === true;
const isModal = (n: { type: unknown }) => n.type === "Modal" || n.type === "RCTModalHostView" || n.type === Modal;
const modals = () => [screen.root!, ...screen.root!.queryAll(() => true)].filter(isModal);

async function fromScratch(form: (id?: string) => React.JSX.Element) {
  await render(form());
  await fireEvent.press(await screen.findByText("Start from scratch"));
  await screen.findByLabelText("Name");
}

const BACK = { type: "GO_BACK" };

/** What a back press or swipe does: the guard's callback while it's on, else the navigation goes through. */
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
  mockPrevent.enabled = false;
  mockPrevent.callback = undefined;
  mockDisable.mockImplementation(() => {
    mockPrevent.enabled = false;
  });
});

describe("BehaviourFormScreen: starters", () => {
  it("lists Start from scratch and the starters", async () => {
    const { form } = await setup();
    await render(form());
    expect(await screen.findByText("Start from scratch")).toBeTruthy();
    for (const name of ["Smoking", "Vaping", "Alcohol", "Social media", "Nail biting", "Sugar", "Caffeine", "Gambling"]) {
      expect(screen.getByText(name)).toBeTruthy();
    }
  });

  it("picking Nail biting fills the name, 💅 and a count win with an empty amount", async () => {
    const { form } = await setup();
    await render(form());
    await fireEvent.press(await screen.findByText("Nail biting"));

    expect((await screen.findByLabelText("Name")).props.value).toBe("Nail biting");
    expect(screen.getByTestId("form-emoji").props.children).toBe("💅");
    expect(selected("win-0-kind-count")).toBe(true);
    expect(screen.getByTestId("win-0-unit").props.value).toBe("nails");
    expect(screen.getByTestId("win-0-object").props.value).toBe("not bitten");
    expect(screen.getByTestId("win-0-amount").props.value).toBe("");
    expect(screen.queryByTestId("win-1-amount")).toBeNull();
  });

  it("a money starter takes the phone's currency symbol", async () => {
    const { form } = await setup();
    await render(form());
    await fireEvent.press(await screen.findByText("Smoking"));
    await screen.findByLabelText("Name");
    expect(selected("win-0-kind-money")).toBe(true);
    expect(screen.getByTestId("win-0-unit").props.value).toBe("₹");
    expect(selected("win-1-kind-time")).toBe(true);
    expect(selected("win-1-unit-hours")).toBe(true);
  });

  it("Start from scratch begins with 🌿, today, no history and no wins", async () => {
    const { form } = await setup();
    await fromScratch(form);
    expect(nameInput().props.value).toBe("");
    expect(screen.getByTestId("form-emoji").props.children).toBe("🌿");
    expect(screen.getByLabelText("In recovery since, Today")).toBeTruthy();
    expect(selected("history-none")).toBe(true);
    expect(screen.queryByTestId("win-0-amount")).toBeNull();
    expect(screen.getByLabelText("Add a win")).toBeTruthy();
  });
});

describe("BehaviourFormScreen: saving a new one", () => {
  it("an empty name shows a calm note in textMuted and creates nothing", async () => {
    const { svc, form } = await setup();
    const create = jest.spyOn(svc, "create");
    await fromScratch(form);
    await fireEvent.changeText(nameInput(), "   ");
    await fireEvent.press(screen.getByText("Save"));

    const line = screen.getByText(NAME_NEEDED);
    expect(NAME_NEEDED).toBe("Give it a name.");
    expect(StyleSheet.flatten(line.props.style).color).toBe(tokens.light.textMuted);
    expect(create).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("a win with an empty amount gets a calm note and creates nothing", async () => {
    const { svc, form } = await setup();
    const create = jest.spyOn(svc, "create");
    await render(form());
    await fireEvent.press(await screen.findByText("Nail biting"));
    await fireEvent.press(await screen.findByText("Save"));

    const line = screen.getByText(AMOUNT_NEEDED_DAY);
    expect(StyleSheet.flatten(line.props.style).color).toBe(tokens.light.textMuted);
    expect(create).not.toHaveBeenCalled();
  });

  it("creates the behaviour with its date, history and wins, then opens its page", async () => {
    const { svc, form } = await setup();
    await render(form());
    await fireEvent.press(await screen.findByText("Smoking"));
    await screen.findByLabelText("Name");

    await fireEvent.press(screen.getByLabelText("Change emoji"));
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "🚬");
    await fireEvent.press(screen.getByLabelText("Use this"));
    expect(screen.getByTestId("form-emoji").props.children).toBe("🚬");

    const tenAgo = shiftDay(today(), -10);
    await fireEvent.press(screen.getByLabelText("In recovery since, Today"));
    await act(async () => mockDialogs.date!.onDateSelected!(picked(tenAgo)));
    expect(screen.queryByText("date-dialog")).toBeNull();

    await fireEvent.press(screen.getByTestId("history-length"));
    await fireEvent.press(screen.getByLabelText("One more year"));
    await fireEvent.press(screen.getByLabelText("One more month"));
    await fireEvent.press(screen.getByLabelText("One more month"));

    await fireEvent.changeText(screen.getByTestId("win-0-amount"), "120");
    await fireEvent.changeText(screen.getByTestId("win-1-amount"), "1.5");
    await fireEvent.press(screen.getByText("Save"));

    const [b] = await svc.list();
    expect(b).toMatchObject({
      name: "Smoking",
      emoji: "🚬",
      startedOn: tenAgo,
      history: { kind: "length", years: 2, months: 2 },
    });
    expect(b.wins.map((w) => [w.kind, w.unit, w.object, w.per, w.rates.at(-1)!.amount])).toEqual([
      ["money", "₹", "saved", "day", 120],
      ["time", "hours", "of time back", "day", 1.5],
    ]);
    expect(mockRouter.replace).toHaveBeenCalledWith(`/recovery/${b.id}`);
  });

  it("'As long as I can remember' is saved as always", async () => {
    const { svc, form } = await setup();
    await fromScratch(form);
    await fireEvent.changeText(nameInput(), "Sugar");
    await fireEvent.press(screen.getByTestId("history-always"));
    await fireEvent.press(screen.getByText("Save"));
    expect((await svc.list())[0].history).toEqual({ kind: "always" });
  });

  it("the date dialog can't go past today", async () => {
    const { form } = await setup();
    await fromScratch(form);
    await fireEvent.press(screen.getByLabelText("In recovery since, Today"));
    expect(dayKey(mockDialogs.date!.selectableDates!.end!)).toBe(today());
    expect(mockDialogs.date!.initialDate).toBe(`${today()}T00:00:00.000Z`);
  });

  it("asks for notifications after the first behaviour when the Recovery reminder is on", async () => {
    const { svc, form, notifier } = await setup();
    await fromScratch(form);
    await fireEvent.changeText(nameInput(), "Vaping");
    await fireEvent.press(screen.getByText("Save"));
    expect(await svc.list()).toHaveLength(1);
    expect(notifier.request).toHaveBeenCalledTimes(1);
  });

  it("plans the Recovery reminders right after permission is granted", async () => {
    const { form, notifier } = await setup();
    notifier.request.mockImplementation(async () => {
      notifier.permission.mockResolvedValue("granted");
      return "granted";
    });
    await fromScratch(form);
    await fireEvent.changeText(nameInput(), "Vaping");
    await fireEvent.press(screen.getByText("Save"));
    await act(async () => undefined);
    expect(notifier.scheduleManyAt).toHaveBeenCalledTimes(1);
    const [items, content] = notifier.scheduleManyAt.mock.calls[0] as unknown as [{ id: string }[], unknown];
    expect(items.length).toBeGreaterThan(20);
    expect(items.every((i) => i.id.startsWith("recovery."))).toBe(true);
    expect(content).toEqual({ title: "SelfJournal", body: "A gentle nudge from SelfJournal.", data: { url: "/recovery" } });
  });

  it("doesn't ask when the Recovery reminder is off", async () => {
    const { ctx, svc, form, notifier } = await setup();
    await writeReminderSetting(ctx.settings, { enabled: false, hour: 21, minute: 0 });
    await fromScratch(form);
    await fireEvent.changeText(nameInput(), "Vaping");
    await fireEvent.press(screen.getByText("Save"));
    expect(await svc.list()).toHaveLength(1);
    expect(notifier.request).not.toHaveBeenCalled();
  });

  it("doesn't ask on a later behaviour", async () => {
    const { svc, form, notifier } = await setup();
    await svc.create({ name: "Sugar", emoji: "🍬", startedOn: today(), history: null, wins: [] });
    await fromScratch(form);
    await fireEvent.changeText(nameInput(), "Vaping");
    await fireEvent.press(screen.getByText("Save"));
    expect(await svc.list()).toHaveLength(2);
    expect(notifier.request).not.toHaveBeenCalled();
  });
});

describe("BehaviourFormScreen: editing", () => {
  const alcohol = (): BehaviourInput => ({
    name: "Alcohol",
    emoji: "🍷",
    startedOn: shiftDay(today(), -20),
    history: { kind: "length", years: 10, months: 0 },
    wins: [{ kind: "money", unit: "₹", object: "saved", per: "week", amount: 700 }],
  });

  it("loads the behaviour and saves a new amount through update", async () => {
    const { svc, form } = await setup();
    const b = await svc.create(alcohol());
    const update = jest.spyOn(svc, "update");
    await render(form(b.id));

    expect((await screen.findByLabelText("Name")).props.value).toBe("Alcohol");
    expect(screen.getByTestId("form-emoji").props.children).toBe("🍷");
    expect(selected("history-length")).toBe(true);
    expect(screen.getByText("10 years")).toBeTruthy();
    expect(selected("win-0-per-week")).toBe(true);
    expect(screen.getByTestId("win-0-amount").props.value).toBe("700");

    await fireEvent.changeText(screen.getByTestId("win-0-amount"), "900");
    await fireEvent.press(screen.getByText("Save"));

    expect(update).toHaveBeenCalledTimes(1);
    const [id, input] = update.mock.calls[0];
    expect(id).toBe(b.id);
    expect(input.wins).toEqual([
      { id: b.wins[0].id, kind: "money", unit: "₹", object: "saved", per: "week", amount: 900 },
    ]);
    expect(input).toMatchObject({ name: "Alcohol", startedOn: b.startedOn, history: b.history });
    expect(mockRouter.back).toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("removing a saved win asks first, then saves without it", async () => {
    const { svc, form } = await setup();
    const b = await svc.create(alcohol());
    await render(form(b.id));
    await fireEvent.press(await screen.findByTestId("win-0-remove"));
    await fireEvent.press(screen.getByLabelText("Remove"));
    await fireEvent.press(screen.getByText("Save"));
    expect((await svc.get(b.id))!.wins).toEqual([]);
  });

  it("an unknown id says so", async () => {
    const { form } = await setup();
    await render(form("nope"));
    expect(await screen.findByText("This one couldn't be found.")).toBeTruthy();
  });
});

describe("BehaviourFormScreen: leaving without saving", () => {
  const alcohol = (): BehaviourInput => ({
    name: "Alcohol",
    emoji: "🍷",
    startedOn: shiftDay(today(), -20),
    history: null,
    wins: [{ kind: "money", unit: "₹", object: "saved", per: "day", amount: 100 }],
  });

  it("a starter's own values aren't changes: leaving doesn't ask", async () => {
    const { form } = await setup();
    await render(form());
    await fireEvent.press(await screen.findByText("Alcohol"));
    await screen.findByLabelText("Name");
    expect(mockPrevent.enabled).toBe(false);
    await attemptLeave();
    expect(screen.queryByText(LEAVE_MESSAGE)).toBeNull();
    expect(mockDispatch).toHaveBeenCalledWith(BACK);
  });

  it("after typing, leaving asks; Keep editing keeps the input, Leave goes", async () => {
    const { form } = await setup();
    await fromScratch(form);
    await fireEvent.changeText(nameInput(), "Gaming");

    await attemptLeave();
    expect(LEAVE_MESSAGE).toBe("Leave without saving?");
    expect(screen.getByText(LEAVE_MESSAGE)).toBeTruthy();
    expect(mockDispatch).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Keep editing"));
    expect(screen.queryByText(LEAVE_MESSAGE)).toBeNull();
    expect(nameInput().props.value).toBe("Gaming");

    await attemptLeave();
    await fireEvent.press(screen.getByLabelText("Leave"));
    expect(mockDispatch).toHaveBeenCalledWith(BACK);
  });

  it("editing: an unchanged form leaves quietly, a changed amount asks", async () => {
    const { svc, form } = await setup();
    const b = await svc.create(alcohol());
    await render(form(b.id));
    await screen.findByLabelText("Name");
    expect(mockPrevent.enabled).toBe(false);

    await fireEvent.changeText(screen.getByTestId("win-0-amount"), "150");
    await attemptLeave();
    expect(screen.getByText(LEAVE_MESSAGE)).toBeTruthy();
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("no question right after a successful Save", async () => {
    const { form } = await setup();
    await fromScratch(form);
    await fireEvent.changeText(nameInput(), "Gaming");
    expect(mockPrevent.enabled).toBe(true);
    await fireEvent.press(screen.getByText("Save"));

    expect(mockRouter.replace).toHaveBeenCalled();
    expect(mockDisable).toHaveBeenCalled();
    expect(mockPrevent.enabled).toBe(false);
    await attemptLeave();
    expect(screen.queryByText(LEAVE_MESSAGE)).toBeNull();
  });

  it("asks in the screen's own tree, never a Modal", async () => {
    const { form } = await setup();
    await fromScratch(form);
    await fireEvent.changeText(nameInput(), "Gaming");
    await attemptLeave();
    expect(screen.getByText(LEAVE_MESSAGE)).toBeTruthy();
    expect(modals()).toEqual([]);
  });
});

describe("BehaviourFormScreen: keyboard", () => {
  it("the fields and the Save bar sit inside the keyboard-avoiding form", async () => {
    const { form } = await setup();
    await fromScratch(form);
    const root = screen.getByTestId("keyboard-form");
    expect(within(root).getByLabelText("Name")).toBeTruthy();
    expect(within(root).getByText("Save")).toBeTruthy();
  });
});

describe("BehaviourFormScreen: lock", () => {
  it("locking closes the start-date dialog, and the typed name is still there after unlocking", async () => {
    const { form } = await setup();
    const view = await render(form());
    await fireEvent.press(await screen.findByText("Start from scratch"));
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Gaming");
    await fireEvent.press(screen.getByLabelText("In recovery since, Today"));
    expect(screen.getByText("date-dialog")).toBeTruthy();

    mockLocked = true;
    await view.rerender(form());
    expect(screen.queryByText("date-dialog")).toBeNull();

    mockLocked = false;
    await view.rerender(form());
    expect(screen.queryByText("date-dialog")).toBeNull();
    expect(nameInput().props.value).toBe("Gaming");
  });

  it("never puts a Modal in the tree", async () => {
    const { form } = await setup();
    await fromScratch(form);
    await fireEvent.press(screen.getByLabelText("Change emoji"));
    expect(screen.getByLabelText("Use 🚭")).toBeTruthy(); // Recovery's shortcuts
    expect(modals()).toEqual([]);
  });
});
