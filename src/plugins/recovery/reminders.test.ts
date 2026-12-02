import type { Notifier, PermissionState } from "@/core/notifications/types";
import type { AppSettings } from "@/core/settings/app-settings";
import { writeReminderSetting } from "@/core/notifications/reminder-setting";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";

import {
  planRecoveryReminders,
  RECOVERY_REMINDER_CONTENT,
  RECOVERY_REMINDER_DEFAULTS,
  syncRecoveryReminders,
  type RecoveryReminderSource,
} from "./reminders";

const NOW = new Date(2026, 11, 1, 18, 0);
const base = { setting: RECOVERY_REMINDER_DEFAULTS, hasActive: true, openedToday: false, now: NOW };

describe("planRecoveryReminders", () => {
  it("plans 28 days at 21:00, starting today", () => {
    const plan = planRecoveryReminders(base);
    expect(plan).toHaveLength(28);
    expect(plan[0]).toEqual({ id: "recovery.2026-12-01.2100", at: new Date(2026, 11, 1, 21, 0) });
    expect(plan[27].id).toBe("recovery.2026-12-28.2100");
  });

  it("skips today once Recovery was opened", () => {
    const plan = planRecoveryReminders({ ...base, openedToday: true });
    expect(plan).toHaveLength(27);
    expect(plan[0].id).toBe("recovery.2026-12-02.2100");
  });

  it("skips today when the time has passed", () => {
    const plan = planRecoveryReminders({ ...base, now: new Date(2026, 11, 1, 22, 0) });
    expect(plan).toHaveLength(27);
    expect(plan[0].id).toBe("recovery.2026-12-02.2100");
  });

  it("plans nothing when disabled or nothing is active", () => {
    expect(planRecoveryReminders({ ...base, setting: { ...base.setting, enabled: false } })).toEqual([]);
    expect(planRecoveryReminders({ ...base, hasActive: false })).toEqual([]);
  });

  it("uses the set time", () => {
    const plan = planRecoveryReminders({ ...base, setting: { enabled: true, hour: 8, minute: 30 } });
    expect(plan[0]).toEqual({ id: "recovery.2026-12-02.0830", at: new Date(2026, 11, 2, 8, 30) });
  });
});

function fakeNotifier(state: PermissionState) {
  const calls: string[] = [];
  const content: unknown[] = [];
  const live = new Set<string>(["journal.daily-reminder"]);
  const n: Notifier = {
    permission: async () => state,
    request: async () => state,
    scheduleDaily: async () => {},
    scheduleAt: async () => {},
    scheduleManyAt: async (items, c) => {
      content.push(c);
      for (const { id } of items) {
        calls.push(`schedule:${id}`);
        live.add(id);
      }
    },
    scheduledIds: async (prefix) => [...live].filter((id) => id.startsWith(prefix)),
    cancel: async (id) => {
      calls.push(`cancel:${id}`);
      live.delete(id);
    },
    cancelByPrefix: async (prefix) => {
      calls.push(`cancelByPrefix:${prefix}`);
    },
  };
  return { n, calls, content, live };
}

function source(active: boolean, opened: string | null = null): RecoveryReminderSource {
  return {
    list: async () => (active ? [{ id: "b1" } as never] : []),
    lastOpened: async () => opened as never,
  };
}

describe("syncRecoveryReminders", () => {
  let settings: AppSettings;
  beforeEach(async () => {
    const services = createTestServices();
    // Starting the host runs the core migrations, which create the settings table.
    await new PluginHost([], services, { onError: jest.fn() }).start();
    settings = services.settings;
  });

  it("does nothing without permission", async () => {
    const { n, calls } = fakeNotifier("denied");
    await syncRecoveryReminders(source(true), settings, n, NOW);
    expect(calls).toEqual([]);
  });

  it("schedules with the generic content", async () => {
    const { n, calls, content } = fakeNotifier("granted");
    await syncRecoveryReminders(source(true), settings, n, NOW);
    expect(calls).toHaveLength(28);
    expect(content[0]).toEqual({ title: "SelfJournal", body: "A gentle nudge from SelfJournal.", data: { url: "/recovery" } });
    expect(RECOVERY_REMINDER_CONTENT.data.url).toBe("/recovery");
  });

  it("cancels only today's when Recovery was opened, and leaves other plugins alone", async () => {
    const { n, calls, live } = fakeNotifier("granted");
    await syncRecoveryReminders(source(true), settings, n, NOW);
    calls.length = 0;
    await syncRecoveryReminders(source(true, "2026-12-01"), settings, n, NOW);
    expect(calls).toEqual(["cancel:recovery.2026-12-01.2100"]);
    expect(live.has("journal.daily-reminder")).toBe(true);
  });

  it("honours the stored setting", async () => {
    await writeReminderSetting(settings, { enabled: false, hour: 21, minute: 0 });
    const { n, calls } = fakeNotifier("granted");
    await syncRecoveryReminders(source(true), settings, n, NOW);
    expect(calls).toEqual([]);
  });

  it("moves every scheduled reminder when the time changes", async () => {
    const { n, calls, live } = fakeNotifier("granted");
    await syncRecoveryReminders(source(true), settings, n, NOW);
    const before = [...live].filter((id) => id.startsWith("recovery."));
    expect(before).toHaveLength(28);
    calls.length = 0;

    await writeReminderSetting(settings, { enabled: true, hour: 10, minute: 0 });
    await syncRecoveryReminders(source(true), settings, n, NOW);

    // Every 21:00 alarm is cancelled; 10:00 today has passed, so 27 new ones start tomorrow.
    expect(calls.filter((c) => c.startsWith("cancel:")).sort()).toEqual(before.map((id) => `cancel:${id}`).sort());
    const scheduled = calls.filter((c) => c.startsWith("schedule:"));
    expect(scheduled).toHaveLength(27);
    expect(scheduled[0]).toBe("schedule:recovery.2026-12-02.1000");
    expect([...live].filter((id) => id.startsWith("recovery.")).every((id) => id.endsWith(".1000"))).toBe(true);
  });

  it("cancels reminders scheduled under the old day-only ids", async () => {
    const { n, calls, live } = fakeNotifier("granted");
    live.add("recovery.2026-12-01");
    live.add("recovery.2026-12-02");
    await syncRecoveryReminders(source(true), settings, n, NOW);
    expect(calls).toEqual(expect.arrayContaining(["cancel:recovery.2026-12-01", "cancel:recovery.2026-12-02"]));
    expect(live.has("recovery.2026-12-01")).toBe(false);
    expect(live.has("recovery.2026-12-01.2100")).toBe(true);
  });

  it("folds a request made during a run into one more run", async () => {
    const { n } = fakeNotifier("granted");
    const list = jest.fn(async () => [{ id: "b1" } as never]);
    const svc: RecoveryReminderSource = { list, lastOpened: async () => null };
    const a = syncRecoveryReminders(svc, settings, n, NOW);
    const b = syncRecoveryReminders(svc, settings, n, NOW);
    const c = syncRecoveryReminders(svc, settings, n, NOW);
    await Promise.all([a, b, c]);
    expect(list.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
