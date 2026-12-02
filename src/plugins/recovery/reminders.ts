import { dayKey, shiftDay } from "@/core/days/days";
import { applyPlan } from "@/core/notifications/apply-plan";
import { readReminderSetting, type ReminderSetting } from "@/core/notifications/reminder-setting";
import type { NotificationContent, Notifier } from "@/core/notifications/types";
import type { AppSettings } from "@/core/settings/app-settings";

import type { RecoveryService } from "./recovery-service";

/** The Recovery reminder starts on, at 21:00 (design §12). */
export const RECOVERY_REMINDER_DEFAULTS: ReminderSetting = { enabled: true, hour: 21, minute: 0 };

/** Every Recovery reminder id starts with this, so cancelling them never touches another plugin's. */
const PREFIX = "recovery.";

const pad = (n: number) => String(n).padStart(2, "0");

/** Generic on purpose: a reminder never names a behaviour. A tap opens the Recovery tab. */
export const RECOVERY_REMINDER_CONTENT = {
  title: "SelfJournal",
  body: "A gentle nudge from SelfJournal.",
  data: { url: "/recovery" },
} as const satisfies NotificationContent;

export interface PlannedReminder {
  id: string;
  at: Date;
}

/**
 * The reminders to have scheduled from `now`: one per day over the next `days` days (today included) at
 * the set time. None when the reminder is off or nothing is in recovery. Today is skipped once Recovery
 * has been opened, or when the time has passed.
 */
export function planRecoveryReminders(i: {
  setting: ReminderSetting;
  hasActive: boolean;
  openedToday: boolean;
  now: Date;
  days?: number;
}): PlannedReminder[] {
  if (!i.setting.enabled || !i.hasActive) return [];
  const days = i.days ?? 28;
  const today = dayKey(i.now);
  const out: PlannedReminder[] = [];
  for (let n = 0; n < days; n++) {
    if (n === 0 && i.openedToday) continue;
    const day = shiftDay(today, n);
    const [y, mo, d] = day.split("-").map(Number);
    // Local wall-clock time of that day, so DST never shifts a reminder.
    const at = new Date(y, mo - 1, d, i.setting.hour, i.setting.minute);
    if (at.getTime() <= i.now.getTime()) continue;
    // The id carries the day and the time, so a time change re-plans every alarm through applyPlan's diff.
    out.push({ id: `${PREFIX}${day}.${pad(i.setting.hour)}${pad(i.setting.minute)}`, at });
  }
  return out;
}

/** The parts of the service a sync reads. */
export type RecoveryReminderSource = Pick<RecoveryService, "list" | "lastOpened">;

interface SyncArgs {
  svc: RecoveryReminderSource;
  settings: AppSettings;
  n: Notifier;
  now?: Date;
}

async function runSync({ svc, settings, n, now: given }: SyncArgs): Promise<void> {
  if ((await n.permission()) !== "granted") return;
  const now = given ?? new Date();
  const [setting, active, opened] = await Promise.all([
    readReminderSetting(settings, RECOVERY_REMINDER_DEFAULTS),
    svc.list(),
    svc.lastOpened(),
  ]);
  const items = planRecoveryReminders({
    setting,
    hasActive: active.length > 0,
    openedToday: opened === dayKey(now),
    now,
  });
  await applyPlan(n, PREFIX, items, RECOVERY_REMINDER_CONTENT);
}

// One queue for syncs and cancels, so a cancel always lands after any sync that started before it.
let tail: Promise<void> = Promise.resolve();
// A sync that is queued but hasn't started; later requests fold into it.
let pending: { args: SyncArgs; dropped: boolean; promise: Promise<void> } | null = null;

function enqueue(task: () => Promise<void>): Promise<void> {
  const run = tail.then(task);
  tail = run.catch(() => undefined);
  return run;
}

/**
 * Re-plans every Recovery reminder. Without notification permission it does nothing. Serialized: a
 * request made while a sync runs starts one more sync after it, and further requests fold into that one.
 */
export function syncRecoveryReminders(
  svc: RecoveryReminderSource,
  settings: AppSettings,
  n: Notifier,
  now?: Date,
): Promise<void> {
  if (pending) {
    pending.args = { svc, settings, n, now };
    return pending.promise;
  }
  const entry = { args: { svc, settings, n, now }, dropped: false, promise: Promise.resolve() };
  entry.promise = enqueue(async () => {
    if (pending === entry) pending = null;
    if (!entry.dropped) await runSync(entry.args);
  });
  pending = entry;
  return entry.promise;
}

/** Cancels every Recovery reminder, after any sync already running. A queued sync that hasn't started is dropped. */
export function cancelRecoveryReminders(n: Notifier): Promise<void> {
  if (pending) pending.dropped = true;
  pending = null;
  return enqueue(() => n.cancelByPrefix(PREFIX));
}

/** Resolves once every queued sync and cancel has finished. For tests. */
export async function recoveryRemindersSettled(): Promise<void> {
  let seen: Promise<void>;
  do {
    seen = tail;
    await seen;
  } while (seen !== tail);
}
