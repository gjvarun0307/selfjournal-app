import { readReminderSetting, type ReminderSetting } from "@/core/notifications/reminder-setting";
import type { Notifier } from "@/core/notifications/types";
import type { AppSettings } from "@/core/settings/app-settings";

export const REMINDER_ID = "journal.daily-reminder";
// Generic on purpose: never names a habit or behaviour, never nags.
export const REMINDER_CONTENT = { title: "SelfJournal", body: "Time to check in." } as const;

export const DEFAULT_REMINDER: ReminderSetting = { enabled: true, hour: 20, minute: 0 };

export async function syncReminder(settings: AppSettings, n: Notifier): Promise<"scheduled" | "off" | "no-permission"> {
  const r = await readReminderSetting(settings, DEFAULT_REMINDER);
  if (!r.enabled) {
    await n.cancel(REMINDER_ID);
    return "off";
  }
  if ((await n.permission()) !== "granted") return "no-permission";
  await n.scheduleDaily(REMINDER_ID, r.hour, r.minute, REMINDER_CONTENT);
  return "scheduled";
}
