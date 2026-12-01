import { dayKey, shiftDay, type DayKey } from "@/core/days/days";
import type { NotificationContent, Notifier } from "@/core/notifications/types";

import type { HabitsService } from "./habits-service";
import { isPausedOn, isPlannedOn } from "./schedule";
import type { Habit, Pause } from "./types";

/** Every habit reminder id starts with this, so cancelling them never touches another plugin's. */
const PREFIX = "habits.";

/** Generic on purpose: a reminder never names a habit. A tap opens the Habits tab. */
export const HABIT_REMINDER_CONTENT = {
  title: "SelfJournal",
  body: "A gentle nudge from SelfJournal.",
  data: { url: "/habits" },
} as const satisfies NotificationContent;

export interface PlannedReminder {
  id: string;
  at: Date;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** That day's local wall-clock time, so DST never shifts a reminder. */
function atTime(day: DayKey, hhmm: string): Date | null {
  const m = TIME_RE.exec(hhmm);
  if (!m) return null;
  const [y, mo, d] = day.split("-").map(Number);
  return new Date(y, mo - 1, d, Number(m[1]), Number(m[2]));
}

/**
 * The reminders to have scheduled from `now`: every reminder time of every active habit, over the next
 * `days` days (today included), skipping days it isn't planned or is paused, today once it's done,
 * and times already gone. Sorted by time and capped (Android limits alarms per app).
 */
export function planReminders(i: {
  habits: Habit[];
  doneToday: Set<string>;
  pauses: Map<string, Pause[]>;
  now: Date;
  days?: number;
  cap?: number;
}): PlannedReminder[] {
  const days = i.days ?? 28;
  const cap = i.cap ?? 400;
  const today = dayKey(i.now);
  const nowMs = i.now.getTime();
  const out: PlannedReminder[] = [];
  for (const h of i.habits) {
    if (h.archivedAt !== null || h.reminderTimes.length === 0) continue;
    const pauses = i.pauses.get(h.id) ?? [];
    for (let n = 0; n < days; n++) {
      const day = shiftDay(today, n);
      if (!isPlannedOn(h, day) || isPausedOn(pauses, day)) continue;
      if (n === 0 && i.doneToday.has(h.id)) continue;
      for (const t of h.reminderTimes) {
        const at = atTime(day, t);
        if (!at || at.getTime() <= nowMs) continue;
        out.push({ id: `${PREFIX}${h.id}.${day}.${t.replace(":", "")}`, at });
      }
    }
  }
  out.sort((a, b) => a.at.getTime() - b.at.getTime());
  return out.slice(0, cap);
}

/** The parts of the service a sync reads. */
export type ReminderSource = Pick<HabitsService, "list" | "doneOn" | "pauses">;

interface SyncArgs {
  svc: ReminderSource;
  n: Notifier;
  now?: Date;
}

async function runSync({ svc, n, now: given }: SyncArgs): Promise<void> {
  if ((await n.permission()) !== "granted") return;
  const now = given ?? new Date();
  const habits = await svc.list();
  const [doneToday, pauseLists] = await Promise.all([
    svc.doneOn(dayKey(now)),
    Promise.all(habits.map((h) => svc.pauses(h.id))),
  ]);
  const pauses = new Map(habits.map((h, idx) => [h.id, pauseLists[idx]]));
  const items = planReminders({ habits, doneToday, pauses, now });
  // Change only what differs. Ids name the habit, day and time, so a planned id that is already scheduled is
  // already right, and a still-planned reminder is never missing, not even for a moment.
  const planned = new Set(items.map((r) => r.id));
  const current = new Set(await n.scheduledIds(PREFIX));
  // Stale ones go first, which keeps the alarm count under the cap.
  for (const id of current) if (!planned.has(id)) await n.cancel(id);
  const missing = items.filter((r) => !current.has(r.id));
  if (missing.length > 0) await n.scheduleManyAt(missing, HABIT_REMINDER_CONTENT);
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
 * Re-plans every habit reminder. Without notification permission it does nothing. Serialized: a request
 * made while a sync runs starts one more sync after it, and further requests fold into that one.
 */
export function syncHabitReminders(svc: ReminderSource, n: Notifier, now?: Date): Promise<void> {
  if (pending) {
    pending.args = { svc, n, now };
    return pending.promise;
  }
  const entry = { args: { svc, n, now }, dropped: false, promise: Promise.resolve() };
  entry.promise = enqueue(async () => {
    if (pending === entry) pending = null;
    if (!entry.dropped) await runSync(entry.args);
  });
  pending = entry;
  return entry.promise;
}

/** Cancels every habit reminder, after any sync already running. A queued sync that hasn't started is dropped. */
export function cancelHabitReminders(n: Notifier): Promise<void> {
  if (pending) pending.dropped = true;
  pending = null;
  return enqueue(() => n.cancelByPrefix(PREFIX));
}

/** Resolves once every queued sync and cancel has finished. For tests. */
export async function remindersSettled(): Promise<void> {
  let seen: Promise<void>;
  do {
    seen = tail;
    await seen;
  } while (seen !== tail);
}
