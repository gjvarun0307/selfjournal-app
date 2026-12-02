import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { expoNotifier } from "@/core/notifications/notifier";
import type { Notifier, PermissionState } from "@/core/notifications/types";
import { DEFAULT_REMINDER, REMINDER_CONTENT, REMINDER_ID, syncReminder } from "./reminder";
import { readReminderSetting, writeReminderSetting } from "@/core/notifications/reminder-setting";

jest.mock("@/core/notifications/notifier", () => ({
  expoNotifier: {
    permission: jest.fn().mockResolvedValue("granted"),
    request: jest.fn().mockResolvedValue("granted"),
    scheduleDaily: jest.fn().mockResolvedValue(undefined),
    scheduleAt: jest.fn().mockResolvedValue(undefined),
    cancel: jest.fn().mockResolvedValue(undefined),
    cancelByPrefix: jest.fn().mockResolvedValue(undefined),
    scheduleManyAt: jest.fn().mockResolvedValue(undefined),
    scheduledIds: jest.fn().mockResolvedValue([]),
  },
}));

function fakeNotifier(initial: PermissionState, afterRequest: PermissionState = "granted") {
  let state = initial;
  const calls: string[] = [];
  const scheduled: { id: string; hour: number; minute: number; content: { title: string; body: string } }[] = [];
  const n: Notifier = {
    permission: async () => state,
    request: async () => {
      calls.push("request");
      state = afterRequest;
      return state;
    },
    scheduleDaily: async (id, hour, minute, content) => {
      calls.push("schedule");
      scheduled.push({ id, hour, minute, content });
    },
    scheduleAt: async () => {},
    scheduleManyAt: async () => {},
    scheduledIds: async () => [],
    cancelByPrefix: async () => {},
    cancel: async (id) => {
      calls.push(`cancel:${id}`);
    },
  };
  return { n, calls, scheduled };
}

async function freshSettings() {
  const host = new PluginHost(ALL_PLUGINS, createTestServices(), { onError: jest.fn() });
  await host.start();
  return host.contextFor("journal").settings;
}

describe("reminder", () => {
  it("schedules the default 20:00 reminder with the generic copy", async () => {
    const settings = await freshSettings();
    const { n, scheduled } = fakeNotifier("granted");
    expect(await syncReminder(settings, n)).toBe("scheduled");
    expect(scheduled).toEqual([{ id: REMINDER_ID, hour: 20, minute: 0, content: REMINDER_CONTENT }]);
    expect(REMINDER_CONTENT).toEqual({ title: "SelfJournal", body: "Time to check in." });
  });

  it("cancels when disabled", async () => {
    const settings = await freshSettings();
    await writeReminderSetting(settings, { enabled: false, hour: 8, minute: 30 });
    const { n, calls } = fakeNotifier("granted");
    expect(await syncReminder(settings, n)).toBe("off");
    expect(calls).toEqual([`cancel:${REMINDER_ID}`]);
    expect(await readReminderSetting(settings, DEFAULT_REMINDER)).toEqual({ enabled: false, hour: 8, minute: 30 });
  });

  it("schedules nothing without permission", async () => {
    const settings = await freshSettings();
    const { n, scheduled } = fakeNotifier("denied");
    expect(await syncReminder(settings, n)).toBe("no-permission");
    expect(scheduled).toEqual([]);
  });

  it("disabling the journal plugin cancels the reminder", async () => {
    const mocked = jest.mocked(expoNotifier);
    mocked.cancel.mockClear();
    const host = new PluginHost(ALL_PLUGINS, createTestServices(), { onError: jest.fn() });
    await host.start();
    await host.setEnabled("journal", false);
    expect(mocked.cancel).toHaveBeenCalledWith(REMINDER_ID);
  });
});
