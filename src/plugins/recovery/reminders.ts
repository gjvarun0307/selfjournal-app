import type { ReminderSetting } from "@/core/notifications/reminder-setting";

/** The Recovery reminder starts on, at 21:00 (design §12). */
export const RECOVERY_REMINDER_DEFAULTS: ReminderSetting = { enabled: true, hour: 21, minute: 0 };
