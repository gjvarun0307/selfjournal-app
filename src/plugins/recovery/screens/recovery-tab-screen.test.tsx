import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { getRecoveryService } from "../recovery-service";
import type { BehaviourInput } from "../types";
import { EMPTY_COPY, RecoveryTabScreen } from "./recovery-tab-screen";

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

/** Noon on a day of December 2026 (the injected clock). */
const at = (date: number, month = 11) => jest.setSystemTime(new Date(2026, month, date, 12, 0));

const alcohol = (startedOn: DayKey): BehaviourInput => ({
  name: "Alcohol",
  emoji: "🍷",
  startedOn,
  history: null,
  wins: [{ kind: "money", unit: "₹", object: "saved", per: "day", amount: 100 }],
});

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const svc = getRecoveryService(host.contextFor("recovery"));
  const boot = () => Promise.resolve(services);
  const ui = () => (
    <AppProvider boot={boot}>
      <RecoveryTabScreen />
    </AppProvider>
  );
  return { svc, view: () => render(ui()) };
}

async function becomeActive() {
  await act(async () => {
    for (const l of appStateListeners) l("active");
  });
}

/** Every string the tab renders, including accessibility labels. */
const everything = () => JSON.stringify(screen.toJSON());

beforeEach(() => {
  jest.useFakeTimers();
  at(1);
  mockPush.mockClear();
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

describe("RecoveryTabScreen: cards", () => {
  it("shows the since line, the day count and each win", async () => {
    const { svc, view } = await setup();
    await svc.create(alcohol("2026-11-01"));
    await view();

    expect(await screen.findByText("In recovery since Nov 1 · 31 days")).toBeTruthy();
    expect(screen.getByText("🍷 Alcohol")).toBeTruthy();
    expect(screen.getByText("₹3,100 saved")).toBeTruthy();
  });

  it("never shows a clean-day count, slips or anything streak-like, even after a slip", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol("2026-11-01"));
    await svc.logSlip(b.id, "2026-11-20");
    await view();

    expect(await screen.findByText("₹3,000 saved")).toBeTruthy();
    expect(screen.getByText("In recovery since Nov 1 · 31 days")).toBeTruthy();
    expect(everything()).not.toMatch(/clean|slip|streak|missed/i);
  });

  it("never shows a 0: a win with nothing built up yet shows what it adds each day", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol("2026-12-01"));
    await svc.logSlip(b.id, "2026-12-01");
    await view();

    expect(await screen.findByText("Each day: ₹100 saved")).toBeTruthy();
    expect(everything()).not.toMatch(/₹0/);
  });

  it("opens the behaviour's page when a card is tapped", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol("2026-11-01"));
    await view();

    await fireEvent.press(await screen.findByText("🍷 Alcohol"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/recovery/[id]", params: { id: b.id } });
  });

  it("New opens the new-behaviour form", async () => {
    const { svc, view } = await setup();
    await svc.create(alcohol("2026-11-01"));
    await view();
    await screen.findByText("🍷 Alcohol");

    await fireEvent.press(screen.getByRole("button", { name: "New" }));
    expect(mockPush).toHaveBeenCalledWith("/recovery/new");
  });

  it("shows the Archived link with a count only when something is archived", async () => {
    const { svc, view } = await setup();
    await svc.create(alcohol("2026-11-01"));
    const b = await svc.create({ ...alcohol("2026-11-10"), name: "Nail biting", emoji: "💅" });
    await view();
    await screen.findByText("🍷 Alcohol");
    expect(screen.queryByText(/Archived/)).toBeNull();

    await act(() => svc.setArchived(b.id, true));
    await fireEvent.press(await screen.findByText("Archived (1)"));
    expect(mockPush).toHaveBeenCalledWith("/recovery/archived");
    expect(screen.queryByText("💅 Nail biting")).toBeNull();
  });

  it("shows the support link at the bottom", async () => {
    const { svc, view } = await setup();
    await svc.create(alcohol("2026-11-01"));
    await view();
    expect(await screen.findByText("Need support?")).toBeTruthy();
  });
});

describe("RecoveryTabScreen: empty state", () => {
  it("invites gently, with a New button", async () => {
    const { view } = await setup();
    await view();

    expect(await screen.findByText(EMPTY_COPY)).toBeTruthy();
    expect(EMPTY_COPY).toBe("Stepping away from something? You can track it here, at your own pace.");
    const news = screen.getAllByRole("button", { name: "New" });
    await fireEvent.press(news[news.length - 1]);
    expect(mockPush).toHaveBeenCalledWith("/recovery/new");
    expect(screen.getByText("Need support?")).toBeTruthy();
  });
});

describe("RecoveryTabScreen: opening the tab", () => {
  it("marks Recovery opened today, and follows a new day", async () => {
    const { svc, view } = await setup();
    await svc.create(alcohol("2026-11-01"));
    const opened = jest.spyOn(svc, "markOpened");
    await view();

    await screen.findByText("In recovery since Nov 1 · 31 days");
    expect(opened).toHaveBeenCalledWith("2026-12-01");

    at(2);
    await becomeActive();
    expect(await screen.findByText("In recovery since Nov 1 · 32 days")).toBeTruthy();
    expect(screen.getByText("₹3,200 saved")).toBeTruthy();
    expect(opened).toHaveBeenLastCalledWith("2026-12-02");
    expect(await svc.lastOpened()).toBe("2026-12-02");
  });
});

describe("RecoveryTabScreen: milestones", () => {
  it("shows the One week sheet once, and the quiet card line on the day", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol("2026-11-25"));
    const first = await view();

    const line = await screen.findByTestId("milestone-line");
    expect(line.props.children).toMatch(/One week/);
    // Screen readers skip the cards behind the open sheet.
    expect(screen.queryByText("One week today.")).toBeNull();
    expect(screen.getByText("One week today.", { includeHiddenElements: true })).toBeTruthy();
    expect(await svc.shownMilestones(b.id)).toEqual(new Set(["7d"]));

    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByTestId("milestone-line")).toBeNull();
    expect(screen.getByText("One week today.")).toBeTruthy();

    await first.unmount();
    const looked = jest.spyOn(svc, "shownMilestones");
    await view();
    expect(await screen.findByText("One week today.")).toBeTruthy();
    // The reopen has checked for a due milestone and found none.
    await waitFor(() => expect(looked).toHaveBeenCalledWith(b.id));
    await act(async () => undefined);
    expect(screen.queryByTestId("milestone-line")).toBeNull();
  });

  it("has no card line on a day that isn't a milestone", async () => {
    const { svc, view } = await setup();
    await svc.create(alcohol("2026-11-01"));
    await view();
    await screen.findByText("In recovery since Nov 1 · 31 days");
    expect(screen.queryByText(/today\.$/)).toBeNull();
    expect(screen.queryByTestId("milestone-line")).toBeNull();
  });
});
