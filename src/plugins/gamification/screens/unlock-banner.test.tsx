import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { AccessibilityInfo } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import type { Celebration } from "../banners";
import { gamificationPlugin } from "../index";
import { UnlockBanner } from "./unlock-banner";

let mockLocked = false;
jest.mock("@/screens/lock", () => ({ useAppLock: () => ({ locked: mockLocked }) }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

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

beforeEach(() => {
  jest.useFakeTimers();
  mockLocked = false;
  mockBuffer.length = 0;
  mockListeners.clear();
  mockTake.mockClear();
  jest.mocked(router.push).mockClear();
  jest.mocked(Haptics.selectionAsync).mockClear();
  announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  announce.mockRestore();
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

  it("an unlock opens the trophy case on tap and dismisses", async () => {
    mockBuffer.push(unlock("First page"));
    await render(ui());
    await fireEvent.press(screen.getByText("✍️ Bronze · First page"));
    expect(router.push).toHaveBeenCalledWith("/gamification/trophies");
    expect(screen.queryByText("✍️ Bronze · First page")).toBeNull();
  });

  it("a level-up opens the Me tab on tap", async () => {
    mockBuffer.push({ kind: "level", level: 3 });
    await render(ui());
    await fireEvent.press(screen.getByText("⭐ Level 3"));
    expect(router.push).toHaveBeenCalledWith("/me");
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
  });

  it("is Gamification's overlay", () => {
    expect(gamificationPlugin.overlay).toBe(UnlockBanner);
  });
});
