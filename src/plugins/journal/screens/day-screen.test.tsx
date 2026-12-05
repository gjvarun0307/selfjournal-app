import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AppProvider, type AppServices } from "@/core/app-provider";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { dayKey, shiftDay, type DayKey } from "@/core/days/days";
import { getCanvasService } from "../canvas/canvas-service";
import { getJournalService } from "../journal-service";
import { expoNotifier } from "@/core/notifications/notifier";
import { EMPTY_CANVAS_COPY } from "../canvas/screens/canvas-editor";
import { EMPTY_DAY_COPY, JournalDayScreen } from "./day-screen";

let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `entry-${++mockId}` }));

let mockLocked = false;
jest.mock("@/screens/lock", () => ({
  useAppLock: () => ({ locked: mockLocked, withSystemPrompt: <T,>(p: () => Promise<T>) => p() }),
}));

jest.mock("@/core/notifications/notifier", () => ({
  expoNotifier: {
    permission: jest.fn().mockResolvedValue("undetermined"),
    request: jest.fn().mockResolvedValue("granted"),
    scheduleDaily: jest.fn().mockResolvedValue(undefined),
    scheduleAt: jest.fn().mockResolvedValue(undefined),
    scheduleManyAt: jest.fn().mockResolvedValue(undefined),
    scheduledIds: jest.fn().mockResolvedValue([]),
    cancel: jest.fn().mockResolvedValue(undefined),
    cancelByPrefix: jest.fn().mockResolvedValue(undefined),
  },
}));

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: (...args: unknown[]) => mockPush(...args) },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

const today = () => dayKey(new Date());

async function setup() {
  const core = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, core, { onError: jest.fn() });
  await host.start();
  const services: AppServices = { host, bus: core.bus, settings: core.settings, media: core.media };
  const journal = getJournalService(host.contextFor("journal"), (id) => host.entryType(id));
  const boot = () => Promise.resolve(services);
  const tree = (initialDay?: DayKey) => (
    <GestureHandlerRootView>
      <AppProvider boot={boot}>
        <JournalDayScreen initialDay={initialDay} />
      </AppProvider>
    </GestureHandlerRootView>
  );
  const view = () => render(tree());
  const canvas = getCanvasService(host.contextFor("journal"), (id) => host.entryType(id));
  return { core, host, journal, canvas, view, tree };
}

beforeEach(() => {
  mockPush.mockClear();
  mockLocked = false;
});

describe("JournalDayScreen", () => {
  it("shows today's cards in order, steps back a day, and disables next on today", async () => {
    const { journal, view } = await setup();
    await journal.create({ day: today(), typeId: "journal.day", fields: { text: "First thoughts" }, photoIds: [] });
    await journal.create({ day: today(), typeId: "journal.day", fields: { text: "Second thoughts" }, photoIds: [] });
    await journal.create({ day: shiftDay(today(), -1), typeId: "journal.day", fields: { text: "Old thoughts" }, photoIds: [] });
    await view();

    expect(await screen.findByText("First thoughts")).toBeTruthy();
    const texts = screen.getAllByText(/thoughts/).map((n) => n.props.children);
    expect(texts).toEqual(["First thoughts", "Second thoughts"]);
    expect(screen.getByLabelText("Next day").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.queryByLabelText("Today")).toBeNull();

    await fireEvent.press(screen.getByLabelText("Previous day"));
    expect(await screen.findByText("Old thoughts")).toBeTruthy();
    expect(screen.queryByText("First thoughts")).toBeNull();
    expect(screen.getByText("Yesterday")).toBeTruthy();
    expect(screen.getByLabelText("Next day").props.accessibilityState).toMatchObject({ disabled: false });

    await fireEvent.press(screen.getByLabelText("Today"));
    expect(await screen.findByText("First thoughts")).toBeTruthy();
  });

  it("asks about the daily reminder once on mount", async () => {
    const { view } = await setup();
    jest.mocked(expoNotifier.request).mockClear();
    await view();
    await screen.findByText(EMPTY_DAY_COPY);
    await act(async () => undefined);
    expect(expoNotifier.request).toHaveBeenCalledTimes(1);
  });

  it("doesn't ask about the reminder while locked, then asks once after unlock", async () => {
    const { view, tree } = await setup();
    jest.mocked(expoNotifier.request).mockClear();
    mockLocked = true;
    await view();
    await screen.findByText(EMPTY_DAY_COPY);
    await act(async () => undefined);
    expect(expoNotifier.request).not.toHaveBeenCalled();

    mockLocked = false;
    await screen.rerender(tree());
    await act(async () => undefined);
    expect(expoNotifier.request).toHaveBeenCalledTimes(1);

    await screen.rerender(tree());
    await act(async () => undefined);
    expect(expoNotifier.request).toHaveBeenCalledTimes(1);
  });

  it("renders an entry of an unknown type as a plain 'Entry' card", async () => {
    const { core, view } = await setup();
    await core.db.run(
      "INSERT INTO journal_entries (id, day, type_id, fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ["e1", today(), "gone.type", JSON.stringify({ note: "Kept words" }), 1, 1],
    );
    await view();

    expect(await screen.findByText("Kept words")).toBeTruthy();
    expect(screen.getByText("Entry")).toBeTruthy();
  });

  it("shows the calm placeholder and the title when a photo is missing", async () => {
    const { journal, core, view } = await setup();
    const entry = await journal.create({ day: today(), typeId: "journal.game", fields: { game: "Hades" }, photoIds: [] });
    await core.db.run("INSERT INTO journal_entry_photos (entry_id, media_id, position) VALUES (?, 'no-such', 0)", [entry.id]);
    await view();

    expect(await screen.findByText("Hades")).toBeTruthy();
    expect(await screen.findByLabelText("This photo can't be shown right now")).toBeTruthy();
  });

  it("shows kind copy on an empty day", async () => {
    const { view } = await setup();
    await view();
    expect(await screen.findByText("Nothing here yet. Add whatever's on your mind.")).toBeTruthy();
  });

  it("Add entry opens the new-entry route for the shown day", async () => {
    const { view } = await setup();
    await view();
    await screen.findByText("Nothing here yet. Add whatever's on your mind.");

    await fireEvent.press(screen.getByLabelText("Add entry"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/journal/new", params: { day: today() } });

    await fireEvent.press(screen.getByLabelText("Previous day"));
    await fireEvent.press(screen.getByLabelText("Add entry"));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: "/journal/new", params: { day: shiftDay(today(), -1) } });
  });

  it("opens the detail route when a card is pressed", async () => {
    const { journal, view } = await setup();
    const e = await journal.create({ day: today(), typeId: "journal.day", fields: { text: "Tap me" }, photoIds: [] });
    await view();
    await fireEvent.press(await screen.findByText("Tap me"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/journal/[id]", params: { id: e.id } });
  });

  it("reloads when an entry is created", async () => {
    const { journal, view } = await setup();
    await view();
    await screen.findByText("Nothing here yet. Add whatever's on your mind.");
    await act(async () => {
      await journal.create({ day: today(), typeId: "journal.day", fields: { text: "Fresh" }, photoIds: [] });
    });
    expect(await screen.findByText("Fresh")).toBeTruthy();
  });

  describe("Cards and Canvas", () => {
    it("shows neither body until the saved view loads", async () => {
      const { view, canvas } = await setup();
      let resolve!: (v: "cards" | "canvas") => void;
      jest.spyOn(canvas, "view").mockReturnValue(new Promise((r) => (resolve = r)));
      await view();
      await act(async () => undefined);
      expect(screen.queryByLabelText("Add entry")).toBeNull();
      expect(screen.queryByLabelText("Add to the page")).toBeNull();
      expect(screen.getByLabelText("Previous day")).toBeTruthy();
      await act(async () => resolve("canvas"));
      expect(await screen.findByLabelText("Add to the page")).toBeTruthy();
    });

    it("falls back to Cards when the saved view can't be read", async () => {
      const { view, canvas } = await setup();
      const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
      jest.spyOn(canvas, "view").mockRejectedValue(new Error("db closed"));
      try {
        await view();
        expect(await screen.findByLabelText("Add entry")).toBeTruthy();
        expect(screen.getByLabelText("Cards").props.accessibilityState).toMatchObject({ selected: true });
      } finally {
        warn.mockRestore();
      }
    });

    it("opens on Cards, switches to Canvas, and a fresh render opens on Canvas", async () => {
      const { view } = await setup();
      const first = await view();
      await screen.findByText(EMPTY_DAY_COPY);
      expect(screen.getByLabelText("Cards").props.accessibilityState).toMatchObject({ selected: true });
      expect(screen.getByLabelText("Canvas").props.accessibilityRole).toBe("tab");
      expect(screen.queryByTestId("canvas-tap-paper")).toBeNull();

      await fireEvent.press(screen.getByLabelText("Canvas"));
      expect(await screen.findByText(EMPTY_CANVAS_COPY)).toBeTruthy();
      expect(screen.getByLabelText("Canvas").props.accessibilityState).toMatchObject({ selected: true });
      expect(screen.queryByLabelText("Add entry")).toBeNull();
      expect(screen.getByLabelText("Add to the page")).toBeTruthy();

      await act(async () => first.unmount());
      await view();
      expect(await screen.findByText(EMPTY_CANVAS_COPY)).toBeTruthy();
      await act(async () => undefined);

      await fireEvent.press(screen.getByLabelText("Cards"));
      expect(await screen.findByText(EMPTY_DAY_COPY)).toBeTruthy();
      expect(screen.getByLabelText("Add entry")).toBeTruthy();
    });

    it("shows the saved view from the canvas service", async () => {
      const { canvas, view } = await setup();
      await canvas.setView("canvas");
      await view();
      expect(await screen.findByText(EMPTY_CANVAS_COPY)).toBeTruthy();
    });
  });

  it("holds the day controls and the view toggle while a doodle is being drawn", async () => {
    const { canvas, tree } = await setup();
    await canvas.setView("canvas");
    await render(tree(shiftDay(today(), -2)));
    await screen.findByText(EMPTY_CANVAS_COPY);
    const disabled = (label: string) => screen.getByLabelText(label).props.accessibilityState.disabled;
    for (const l of ["Previous day", "Next day", "Today", "Cards", "Canvas"]) expect(disabled(l)).toBeFalsy();
    await fireEvent.press(screen.getByLabelText("Add to the page"));
    await fireEvent.press(screen.getByLabelText("Doodle"));
    for (const l of ["Previous day", "Next day", "Today", "Cards", "Canvas"]) expect({ l, d: disabled(l) }).toEqual({ l, d: true });
    await fireEvent.press(screen.getByLabelText("Cards"));
    expect(screen.queryByLabelText("Undo")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Cancel"));
    for (const l of ["Previous day", "Today", "Cards", "Canvas"]) expect({ l, d: disabled(l) }).toEqual({ l, d: false });
  });

  it("lets the view toggle and Today wrap onto a second line rather than run off a narrow screen", async () => {
    const { tree } = await setup();
    await render(tree(shiftDay(today(), -2)));
    await screen.findByLabelText("Today");
    // On a 720 px emulator screen the toggle and Today were pushed past the right edge, out of reach.
    const flat = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);
    expect(flat("day-header")).toMatchObject({ flexDirection: "row", flexWrap: "wrap" });
    // Toggle and Today stay together, pushed to the right on whichever line they land.
    const controls = screen.getByTestId("day-header-controls");
    expect(flat("day-header-controls")).toMatchObject({ flexDirection: "row", marginLeft: "auto" });
    expect(within(controls).getByLabelText("Cards")).toBeTruthy();
    expect(within(controls).getByLabelText("Today")).toBeTruthy();
  });

  describe("initialDay", () => {
    it("shows a past day", async () => {
      const { tree } = await setup();
      const yesterday = shiftDay(today(), -1);
      await render(tree(yesterday));
      expect(await screen.findByText("Yesterday")).toBeTruthy();
    });

    it("follows a changed initialDay, and today or a future day follows today", async () => {
      const { tree } = await setup();
      await render(tree());
      await screen.findByText(EMPTY_DAY_COPY);
      await screen.rerender(tree(shiftDay(today(), -1)));
      expect(await screen.findByText("Yesterday")).toBeTruthy();
      await screen.rerender(tree(shiftDay(today(), 3)));
      expect(screen.queryByText("Yesterday")).toBeNull();
      expect(screen.getByLabelText("Next day").props.accessibilityState).toMatchObject({ disabled: true });
    });

    it("ignores an invalid day", async () => {
      const { tree } = await setup();
      const past = shiftDay(today(), -3);
      const view = await render(tree(past));
      await screen.findByText(EMPTY_DAY_COPY);
      expect(screen.getByLabelText("Next day").props.accessibilityState).toMatchObject({ disabled: false });
      await view.rerender(tree("2026-13-45" as DayKey));
      await screen.findByText(EMPTY_DAY_COPY);
      expect(screen.getByLabelText("Next day").props.accessibilityState).toMatchObject({ disabled: false });
      expect(screen.getByLabelText("Today")).toBeTruthy();
    });
  });
});
