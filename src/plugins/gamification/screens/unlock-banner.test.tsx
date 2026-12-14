import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { AccessibilityInfo, AppState, type AppStateStatus } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import type { Celebration } from "../banners";
import { gamificationPlugin } from "../index";
import { UnlockBanner } from "./unlock-banner";

let mockLocked = false;
jest.mock("@/screens/lock", () => ({ useAppLock: () => ({ locked: mockLocked }) }));
let mockEnabled: string[] = [];
jest.mock("@/core/app-provider", () => ({ useEnabledPlugins: () => mockEnabled }));
jest.mock("expo-router", () => ({ router: { navigate: jest.fn(), push: jest.fn(), dismissTo: jest.fn() } }));

/** A stand-in for the service's celebration buffer: `takeCelebrations` empties it, `notify` is an award landing. */
const mockBuffer: Celebration[] = [];
const mockListeners = new Set<() => void>();
const mockTake = jest.fn(() => mockBuffer.splice(0));
jest.mock("../use-gamification", () => ({
  useGamification: () => ({
    takeCelebrations: mockTake,
    subscribe: (l: () => void) => {
      mockListeners.add(l);
      return () => mockListeners.delete(l);
    },
  }),
}));

const unlock = (title: string, icon = "✍️"): Celebration => ({
  kind: "unlock",
  achievementId: `journal.${title}`,
  title,
  tier: "bronze",
  icon,
});

async function notify(...waiting: Celebration[]) {
  mockBuffer.push(...waiting);
  await act(async () => {
    for (const l of [...mockListeners]) l();
  });
}

const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

const ui = () => (
  <GestureHandlerRootView>
    <UnlockBanner />
  </GestureHandlerRootView>
);

let announce: jest.SpyInstance;
const appStateListeners = new Set<(s: AppStateStatus) => void>();
const moveApp = (state: AppStateStatus) =>
  act(async () => {
    for (const l of [...appStateListeners]) l(state);
  });

/** The banner's tap and its accessibility "activate" both open it. */
const tap = () => act(async () => fireGestureHandler(getByGestureTestId("unlock-banner-tap"), []));

beforeEach(() => {
  jest.useFakeTimers();
  mockLocked = false;
  mockEnabled = [];
  mockBuffer.length = 0;
  mockListeners.clear();
  mockTake.mockClear();
  jest.mocked(router.push).mockClear();
  jest.mocked(router.navigate).mockClear();
  jest.mocked(router.dismissTo).mockClear();
  appStateListeners.clear();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_t, l) => {
    const listener = l as (s: AppStateStatus) => void;
    appStateListeners.add(listener);
    return { remove: () => appStateListeners.delete(listener) } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
  jest.mocked(Haptics.selectionAsync).mockClear();
  announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  announce.mockRestore();
  jest.restoreAllMocks();
});

describe("UnlockBanner sticker-tray line", () => {
  const LINE = "Added to your sticker tray.";

  it("unlock banner adds the sticker-tray line while Journal is on", async () => {
    mockEnabled = ["journal"];
    mockBuffer.push(unlock("First page"));
    await render(ui());
    expect(screen.getByText(LINE)).toBeTruthy();
    expect(screen.getByRole("button", { name: `✍️ Bronze · First page. ${LINE}` })).toBeTruthy();
  });

  it("a many banner gets the line too", async () => {
    mockEnabled = ["journal"];
    mockBuffer.push(unlock("A"), unlock("B"), unlock("C"));
    await render(ui());
    expect(screen.getByText(LINE)).toBeTruthy();
  });

  it("not on a level banner", async () => {
    mockEnabled = ["journal"];
    mockBuffer.push({ kind: "level", level: 2 });
    await render(ui());
    expect(screen.getByText("⭐ Level 2")).toBeTruthy();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("not while Journal is off", async () => {
    mockBuffer.push(unlock("First page"));
    await render(ui());
    expect(screen.getByText("✍️ Bronze · First page")).toBeTruthy();
    expect(screen.queryByText(LINE)).toBeNull();
  });
});

describe("UnlockBanner", () => {
  it("shows one unlock with its icon, tier and title, then leaves after 4000 ms", async () => {
    mockBuffer.push(unlock("First page"));
    await render(ui());
    expect(screen.getByText("✍️ Bronze · First page")).toBeTruthy();
    await advance(3999);
    expect(screen.getByText("✍️ Bronze · First page")).toBeTruthy();
    await advance(1);
    expect(screen.queryByText("✍️ Bronze · First page")).toBeNull();
  });

  it("collapses three unlocks into one banner, then shows the level-up", async () => {
    mockBuffer.push(unlock("First page"), unlock("First tick", "✅"), unlock("Day one", "🌱"), { kind: "level", level: 2 });
    await render(ui());
    expect(screen.getByText("🏆 3 trophies unlocked")).toBeTruthy();
    expect(screen.queryByText("⭐ Level 2")).toBeNull();
    await advance(4000);
    expect(screen.queryByText("🏆 3 trophies unlocked")).toBeNull();
    expect(screen.getByText("⭐ Level 2")).toBeTruthy();
    await advance(4000);
    expect(screen.queryByText("⭐ Level 2")).toBeNull();
  });

  it("while locked, renders nothing and leaves the celebrations in the service; once unlocked, shows them", async () => {
    mockLocked = true;
    mockBuffer.push(unlock("First page"));
    await render(ui());
    await notify();
    expect(screen.queryByText("✍️ Bronze · First page")).toBeNull();
    expect(mockTake).not.toHaveBeenCalled();
    expect(mockBuffer).toHaveLength(1);

    mockLocked = false;
    await screen.rerender(ui());
    expect(screen.getByText("✍️ Bronze · First page")).toBeTruthy();
    expect(mockBuffer).toHaveLength(0);
  });

  it("an unlock opens the trophy case on tap (navigate, never a second push) and dismisses", async () => {
    mockBuffer.push(unlock("First page"));
    await render(ui());
    await tap();
    expect(router.navigate).toHaveBeenCalledWith("/gamification/trophies");
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByText("✍️ Bronze · First page")).toBeNull();
  });

  it("a level-up opens the Me tab on tap with dismissTo, so it unwinds to the existing tabs", async () => {
    mockBuffer.push({ kind: "level", level: 3 });
    await render(ui());
    await tap();
    expect(router.dismissTo).toHaveBeenCalledWith("/me");
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("opens at most once per banner, even if two taps land before it goes", async () => {
    mockBuffer.push(unlock("First page"));
    await render(ui());
    const handler = getByGestureTestId("unlock-banner-tap");
    const card = screen.getByRole("button", { name: "✍️ Bronze · First page" });
    await act(async () => {
      fireGestureHandler(handler, []);
      fireGestureHandler(handler, []);
      fireEvent(card, "accessibilityAction", { nativeEvent: { actionName: "activate" } });
    });
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it("is one button labelled with its text, and TalkBack's activate opens it", async () => {
    mockBuffer.push(unlock("First page"));
    await render(ui());
    const card = screen.getByRole("button", { name: "✍️ Bronze · First page" });
    expect(card.props.accessibilityHint).toBe("Opens the trophy case");
    await act(async () => {
      fireEvent(card, "accessibilityAction", { nativeEvent: { actionName: "activate" } });
    });
    expect(router.navigate).toHaveBeenCalledWith("/gamification/trophies");
  });

  it("holds while the app is away (e.g. behind the privacy cover), then gets its full time back", async () => {
    mockBuffer.push(unlock("One year", "🌅"));
    await render(ui());
    await advance(2000);
    await moveApp("background");
    await advance(30000);
    expect(screen.getByText("🌅 Bronze · One year")).toBeTruthy();
    await moveApp("active");
    await advance(3999);
    expect(screen.getByText("🌅 Bronze · One year")).toBeTruthy();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(screen.queryByText("🌅 Bronze · One year")).toBeNull();
  });

  it("announces each banner's text and gives one light haptic per banner", async () => {
    mockBuffer.push(unlock("First page"), { kind: "level", level: 2 });
    await render(ui());
    expect(announce).toHaveBeenLastCalledWith("✍️ Bronze · First page");
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    await advance(4000);
    expect(announce).toHaveBeenLastCalledWith("⭐ Level 2");
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);
  });

  it("a failed haptic is swallowed", async () => {
    jest.mocked(Haptics.selectionAsync).mockRejectedValueOnce(new Error("no vibrator"));
    mockBuffer.push(unlock("First page"));
    await render(ui());
    await act(async () => {});
    expect(screen.getByText("✍️ Bronze · First page")).toBeTruthy();
  });

  it("celebrations arriving while a banner shows wait, then are taken together", async () => {
    mockBuffer.push(unlock("First page"));
    await render(ui());
    await notify(unlock("First tick", "✅"), unlock("Day one", "🌱"));
    await notify(unlock("Ten ticks", "🔟"));
    expect(mockBuffer).toHaveLength(3);
    await advance(4000);
    expect(screen.getByText("🏆 3 trophies unlocked")).toBeTruthy();
    expect(mockBuffer).toHaveLength(0);
  });

  it("a later award shows a banner once the screen is clear", async () => {
    await render(ui());
    expect(screen.queryByTestId("unlock-banner")).toBeNull();
    await notify({ kind: "level", level: 4 });
    expect(screen.getByText("⭐ Level 4")).toBeTruthy();
  });

  it("a swipe up dismisses it", async () => {
    mockBuffer.push(unlock("First page"));
    await render(ui());
    await act(async () => fireGestureHandler(getByGestureTestId("unlock-banner-swipe"), []));
    expect(screen.queryByText("✍️ Bronze · First page")).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("tap and swipe are both Gesture Handler gestures (no separate Pressable); their exclusivity is checked on device", async () => {
    mockBuffer.push(unlock("First page"));
    await render(ui());
    expect(getByGestureTestId("unlock-banner-tap")).toBeTruthy();
    expect(getByGestureTestId("unlock-banner-swipe")).toBeTruthy();
  });

  it("is Gamification's overlay", () => {
    expect(gamificationPlugin.overlay).toBe(UnlockBanner);
  });
});
