import type { AppSettings } from "@/core/settings/app-settings";
import type { Notifier } from "./types";

export interface ReminderSetting {
  enabled: boolean;
  hour: number;
  minute: number;
}

// Plain keys: each plugin passes its own scoped settings, so they land under `plugin.<id>.`.
const ENABLED_KEY = "reminder.enabled";
const TIME_KEY = "reminder.time";
const ASKED_KEY = "reminder.asked";

const pad = (n: number) => String(n).padStart(2, "0");

function parseTime(value: string | null, defaults: ReminderSetting): { hour: number; minute: number } {
  const m = value === null ? null : /^(\d{2}):(\d{2})$/.exec(value);
  if (m) {
    const hour = Number(m[1]);
    const minute = Number(m[2]);
    if (hour <= 23 && minute <= 59) return { hour, minute };
  }
  return { hour: defaults.hour, minute: defaults.minute };
}

export async function readReminderSetting(settings: AppSettings, defaults: ReminderSetting): Promise<ReminderSetting> {
  const [enabled, time] = await Promise.all([settings.get(ENABLED_KEY), settings.get(TIME_KEY)]);
  return {
    enabled: enabled === null ? defaults.enabled : enabled !== "0",
    ...parseTime(time, defaults),
  };
}

export async function writeReminderSetting(settings: AppSettings, r: ReminderSetting): Promise<void> {
  await settings.setMany({ [ENABLED_KEY]: r.enabled ? "1" : "0", [TIME_KEY]: `${pad(r.hour)}:${pad(r.minute)}` });
}

/** Asks for notification permission once, ever, through the app-lock-aware prompt wrapper. */
export async function askOnce(
  settings: AppSettings,
  n: Notifier,
  runPrompt: <T>(p: () => Promise<T>) => Promise<T>,
): Promise<void> {
  if ((await settings.get(ASKED_KEY)) !== null) return;
  if ((await n.permission()) !== "undetermined") return;
  await settings.set(ASKED_KEY, "1");
  await runPrompt(() => n.request());
}
