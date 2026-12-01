// A local factory replaces the root mock so each call's result is controllable here.
const mockOrder: string[] = [];
jest.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DAILY: "daily", DATE: "date" },
  AndroidImportance: { DEFAULT: 3 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async (id: string) => {
    mockOrder.push(`channel:${id}`);
    return null;
  }),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(async () => {
    mockOrder.push("request");
    return { status: "granted", canAskAgain: true };
  }),
  scheduleNotificationAsync: jest.fn(async () => {
    mockOrder.push("schedule");
    return "id";
  }),
  cancelScheduledNotificationAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
}));

import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { expoNotifier, toState } from "./notifier";

const mocked = jest.mocked(Notifications);

beforeEach(() => {
  mockOrder.length = 0;
  // The jest-expo preset runs as iOS; the channel only exists on Android.
  jest.replaceProperty(Platform, "OS", "android");
});

describe("toState", () => {
  it("maps granted to granted", () => {
    expect(toState({ status: "granted", canAskAgain: true })).toBe("granted");
  });

  it("maps denied that can still ask (Android 13+ before the first ask) to undetermined", () => {
    expect(toState({ status: "denied", canAskAgain: true })).toBe("undetermined");
  });

  it("maps denied that can't ask again to denied", () => {
    expect(toState({ status: "denied", canAskAgain: false })).toBe("denied");
  });
});

describe("expoNotifier", () => {
  it("permission() uses canAskAgain", async () => {
    mocked.getPermissionsAsync.mockResolvedValueOnce({ status: "denied", canAskAgain: true } as never);
    expect(await expoNotifier.permission()).toBe("undetermined");
    mocked.getPermissionsAsync.mockResolvedValueOnce({ status: "denied", canAskAgain: false } as never);
    expect(await expoNotifier.permission()).toBe("denied");
  });

  it("creates the reminders channel before requesting", async () => {
    expect(await expoNotifier.request()).toBe("granted");
    expect(mockOrder).toEqual(["channel:reminders", "request"]);
  });

  it("creates the channel before scheduling a daily trigger on it", async () => {
    await expoNotifier.scheduleDaily("rid", 7, 45, { title: "T", body: "B" });
    expect(mockOrder).toEqual(["channel:reminders", "schedule"]);
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: "rid",
      content: { title: "T", body: "B" },
      trigger: { type: "daily", hour: 7, minute: 45, channelId: "reminders" },
    });
  });

  it("scheduleAt creates the channel first, then schedules a date trigger", async () => {
    const date = new Date(2026, 10, 13, 8, 0);
    await expoNotifier.scheduleAt("hid", date, { title: "T", body: "B", data: { k: "v" } });
    expect(mockOrder).toEqual(["channel:reminders", "schedule"]);
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: "hid",
      content: { title: "T", body: "B", data: { k: "v" } },
      trigger: { type: "date", date, channelId: "reminders" },
    });
  });

  it("scheduleManyAt creates the channel once for the whole batch, then schedules each date trigger", async () => {
    mocked.scheduleNotificationAsync.mockClear();
    const a = new Date(2026, 10, 13, 8, 0);
    const b = new Date(2026, 10, 14, 8, 0);
    const c = new Date(2026, 10, 15, 8, 0);
    await expoNotifier.scheduleManyAt(
      [{ id: "h.a", at: a }, { id: "h.b", at: b }, { id: "h.c", at: c }],
      { title: "T", body: "B" },
    );
    expect(mockOrder).toEqual(["channel:reminders", "schedule", "schedule", "schedule"]);
    expect(mocked.scheduleNotificationAsync.mock.calls.map((x) => x[0])).toEqual([
      { identifier: "h.a", content: { title: "T", body: "B" }, trigger: { type: "date", date: a, channelId: "reminders" } },
      { identifier: "h.b", content: { title: "T", body: "B" }, trigger: { type: "date", date: b, channelId: "reminders" } },
      { identifier: "h.c", content: { title: "T", body: "B" }, trigger: { type: "date", date: c, channelId: "reminders" } },
    ]);
  });

  it("scheduleManyAt with nothing to schedule makes no native calls", async () => {
    await expoNotifier.scheduleManyAt([], { title: "T", body: "B" });
    expect(mockOrder).toEqual([]);
  });

  it("scheduledIds lists only the scheduled ids with that prefix", async () => {
    mocked.getAllScheduledNotificationsAsync.mockResolvedValueOnce([
      { identifier: "journal.daily-reminder" },
      { identifier: "habits.a.2026-11-13.0800" },
      { identifier: "habits.b.2026-11-14.2100" },
    ] as never);
    expect((await expoNotifier.scheduledIds("habits.")).sort()).toEqual([
      "habits.a.2026-11-13.0800",
      "habits.b.2026-11-14.2100",
    ]);
  });

  it("cancelByPrefix cancels exactly the scheduled ids with that prefix", async () => {
    mocked.cancelScheduledNotificationAsync.mockClear();
    mocked.getAllScheduledNotificationsAsync.mockResolvedValueOnce([
      { identifier: "journal.daily-reminder" },
      { identifier: "habits.a.2026-11-13.0800" },
      { identifier: "habits.b.2026-11-14.2100" },
    ] as never);
    await expoNotifier.cancelByPrefix("habits.");
    expect(mocked.cancelScheduledNotificationAsync.mock.calls.map((c) => c[0]).sort()).toEqual([
      "habits.a.2026-11-13.0800",
      "habits.b.2026-11-14.2100",
    ]);
  });
});
