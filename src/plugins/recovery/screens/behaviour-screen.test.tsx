import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { AppProvider, type AppServices } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { getRecoveryService } from "../recovery-service";
import type { BehaviourInput, History } from "../types";
import { BehaviourScreen, historyLine } from "./behaviour-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockId}` }));

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: {
      push: (...a: unknown[]) => mockRouter.push(...a),
      back: (...a: unknown[]) => mockRouter.back(...a),
      replace: (...a: unknown[]) => mockRouter.replace(...a),
    },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

jest.mock("@/screens/lock", () => ({ useAppLock: () => ({ locked: false }) }));

jest.mock("@expo/ui/jetpack-compose", () => ({
  Host: ({ children }: { children: ReactNode }) => children,
  DatePickerDialog: () => null,
}));

const alcohol = (over: Partial<BehaviourInput> = {}): BehaviourInput => ({
  name: "Alcohol",
  emoji: "🍷",
  startedOn: "2026-11-01",
  history: { kind: "length", years: 10, months: 0 },
  wins: [
    { kind: "money", unit: "₹", object: "saved", per: "day", amount: 100 },
    { kind: "time", unit: "hours", object: "back", per: "day", amount: 2 },
  ],
  ...over,
});

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const svc = getRecoveryService(host.contextFor("recovery"));
  const boot = () => Promise.resolve(services);
  const view = (id: string) =>
    render(
      <AppProvider boot={boot}>
        <BehaviourScreen id={id} />
      </AppProvider>,
    );
  return { host, core, svc, view };
}

/** Every string the page renders, including accessibility labels. */
const everything = () => JSON.stringify(screen.toJSON());

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 1, 12, 0));
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

describe("historyLine", () => {
  const line = (h: History) => historyLine(h);
  it("words each kind of history", () => {
    expect(line({ kind: "length", years: 10, months: 0 })).toBe("Part of your life for 10 years");
    expect(line({ kind: "length", years: 1, months: 0 })).toBe("Part of your life for 1 year");
    expect(line({ kind: "length", years: 10, months: 5 })).toBe("Part of your life for about 10 years");
    expect(line({ kind: "length", years: 9, months: 6 })).toBe("Part of your life for about 10 years");
    expect(line({ kind: "length", years: 0, months: 8 })).toBe("Part of your life for about 8 months");
    expect(line({ kind: "length", years: 0, months: 1 })).toBe("Part of your life for about 1 month");
    expect(line({ kind: "always" })).toBe("Part of your life for as long as you can remember");
    expect(line(null)).toBeNull();
    expect(line({ kind: "length", years: 0, months: 0 })).toBeNull();
  });
});

describe("BehaviourScreen", () => {
  it("shows the header, since line, history, two wins and Log a slip", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol());
    await view(b.id);

    expect(await screen.findByText("In recovery since Nov 1 · 31 days")).toBeTruthy();
    expect(screen.getByText("Alcohol")).toBeTruthy();
    expect(screen.getByText("🍷")).toBeTruthy();
    expect(screen.getByText("Part of your life for 10 years")).toBeTruthy();
    expect(screen.getByText("₹3,100 saved")).toBeTruthy();
    expect(screen.getByText("2 days 14 hours back")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Log a slip" })).toBeTruthy();
    expect(screen.getByText("Need support?")).toBeTruthy();
  });

  it("never shows a clean-day count, a streak or missed days, even after a slip", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol());
    await svc.logSlip(b.id, "2026-11-20");
    await view(b.id);

    expect(await screen.findByText("₹3,000 saved")).toBeTruthy();
    expect(screen.getByText("In recovery since Nov 1 · 31 days")).toBeTruthy();
    expect(everything()).not.toMatch(/clean day|streak|missed/i);
  });

  it("never shows a 0: wins with nothing built up yet show what they add each day", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol({ startedOn: "2026-12-01" }));
    await svc.logSlip(b.id, "2026-12-01");
    await view(b.id);

    expect(await screen.findByText("Each day: ₹100 saved")).toBeTruthy();
    expect(screen.getByText("Each day: 2 hours back")).toBeTruthy();
    expect(everything()).not.toMatch(/₹0|0 minutes/);
  });

  it("marks Recovery opened today", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol());
    await view(b.id);
    await screen.findByText("Alcohol");
    await waitFor(async () => expect(await svc.lastOpened()).toBe("2026-12-01"));
  });

  it("shows Fix a logged slip only when a slip exists, and it lists the days without a count", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol());
    await view(b.id);
    await screen.findByText("Alcohol");
    expect(screen.queryByText("Fix a logged slip")).toBeNull();

    await act(() => svc.logSlip(b.id, "2026-11-20").then(() => undefined));
    await fireEvent.press(await screen.findByText("Fix a logged slip"));
    expect(screen.getByText("Logged days")).toBeTruthy();
    expect(screen.getByText("Nov 20")).toBeTruthy();
  });

  it("Fix a logged slip: the heading has no number, and Remove removes that day", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol());
    await svc.logSlip(b.id, "2026-11-20");
    await svc.logSlip(b.id, "2026-11-25");
    const removeSlip = jest.spyOn(svc, "removeSlip");
    await view(b.id);

    await fireEvent.press(await screen.findByText("Fix a logged slip"));
    const heading = screen.getByRole("header", { name: "Logged days" });
    expect(JSON.stringify(heading.props.children)).not.toMatch(/\d/);

    await fireEvent.press(screen.getByRole("button", { name: "Remove Nov 20" }));
    expect(removeSlip).toHaveBeenCalledWith(b.id, "2026-11-20");
    expect(await svc.slips(b.id)).toEqual(["2026-11-25"]);
    await waitFor(() => expect(screen.queryByText("Nov 20")).toBeNull());
    expect(screen.getByText("Nov 25")).toBeTruthy();
  });

  it("with Journal on: From your journal lists linked entries newest first and opens one", async () => {
    const { svc, core, view } = await setup();
    const b = await svc.create(alcohol());
    const link = { pluginId: "recovery", refId: b.id, label: b.name, emoji: b.emoji };
    await core.bus.emit("journal.entryCreated", { entryId: "e-old", typeId: "recovery.note", day: "2026-11-10", links: [link] });
    await core.bus.emit("journal.entryCreated", { entryId: "e-new", typeId: "recovery.slip", day: "2026-11-25", links: [link] });
    await view(b.id);

    expect(await screen.findByText("From your journal")).toBeTruthy();
    const rows = screen.getAllByTestId(/^linked-entry-/);
    expect(rows.map((r) => r.props.testID)).toEqual(["linked-entry-e-new", "linked-entry-e-old"]);
    expect(within(rows[0]).getByText("Nov 25")).toBeTruthy();
    expect(within(rows[0]).getByText("Slip reflection")).toBeTruthy();
    expect(within(rows[1]).getByText("Nov 10")).toBeTruthy();
    expect(within(rows[1]).getByText("Recovery note")).toBeTruthy();

    await fireEvent.press(rows[0]);
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/journal/[id]", params: { id: "e-new" } });
  });

  it("a linked entry with no type, or an unknown one, shows just its date", async () => {
    const { svc, core, view } = await setup();
    const b = await svc.create(alcohol());
    const link = { pluginId: "recovery", refId: b.id, label: b.name, emoji: b.emoji };
    await svc.indexLink({ entryId: "e-untyped", day: "2026-11-10", links: [link] });
    await core.bus.emit("journal.entryCreated", { entryId: "e-gone", typeId: "gone.type", day: "2026-11-12", links: [link] });
    await view(b.id);

    for (const [id, date] of [["e-untyped", "Nov 10"], ["e-gone", "Nov 12"]]) {
      const row = await screen.findByTestId(`linked-entry-${id}`);
      // Only the date: icons render as empty text nodes in tests.
      const texts = within(row).getAllByText(/./).map((t) => t.props.children).filter((c) => typeof c === "string" && c !== "");
      expect(texts).toEqual([date]);
    }
  });

  it("Write a recovery note opens the editor linked to the behaviour, returning here", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol());
    await view(b.id);

    await fireEvent.press(await screen.findByRole("button", { name: "Write a recovery note" }));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: "/journal/edit",
      params: {
        typeId: "recovery.note",
        day: "2026-12-01",
        link: JSON.stringify({ pluginId: "recovery", refId: b.id, label: "Alcohol", emoji: "🍷" }),
        returnTo: `/recovery/${b.id}`,
      },
    });
  });

  it("with Journal off: no From your journal and no Write a recovery note", async () => {
    const { host, svc, view } = await setup();
    const b = await svc.create(alcohol());
    await host.setEnabled("journal", false);
    await view(b.id);

    await screen.findByText("Alcohol");
    expect(screen.queryByText("From your journal")).toBeNull();
    expect(screen.queryByText("Write a recovery note")).toBeNull();
  });

  it("Edit opens the form", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol());
    await view(b.id);
    await fireEvent.press(await screen.findByRole("button", { name: "Edit" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/recovery/[id]/edit", params: { id: b.id } });
  });

  it("Archive archives it and goes back", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol());
    await view(b.id);
    await fireEvent.press(await screen.findByRole("button", { name: "Archive" }));
    expect((await svc.get(b.id))?.archivedAt).not.toBeNull();
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("Delete asks first; Keep it keeps it, Delete removes it and goes back", async () => {
    const { svc, view } = await setup();
    const b = await svc.create(alcohol());
    await view(b.id);

    await fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
    expect(
      screen.getByText("Delete Alcohol? Its wins and logged days go too. Journal entries about it stay in your journal."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep it" }));
    expect(await svc.get(b.id)).not.toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    expect(await svc.get(b.id)).toBeNull();
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("says so calmly when the behaviour isn't there", async () => {
    const { view } = await setup();
    await view("nope");
    expect(await screen.findByText("This one couldn't be found.")).toBeTruthy();
  });
});
