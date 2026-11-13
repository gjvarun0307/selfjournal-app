import type { Notifier, PermissionState } from "@/core/notifications/types";

import { HABIT_REMINDER_CONTENT, planReminders, syncHabitReminders, type ReminderSource } from "./reminders";
import type { Habit, Pause } from "./types";

// Friday 2026-11-13, 19:00 local.
const NOW = new Date(2026, 10, 13, 19, 0);

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: "h1",
    name: "Piano",
    emoji: "🎹",
    tint: "sage",
    frequency: { kind: "daily" },
    timeOfDay: "any",
    tinyVersion: null,
    why: null,
    startedOn: "2026-11-01",
    reminderTimes: ["08:00", "21:00"],
    archivedAt: null,
    createdAt: 1,
    updatedAt: 1,
    ...over,
  };
}

function plan(habits: Habit[], over: { doneToday?: string[]; pauses?: Map<string, Pause[]>; cap?: number } = {}) {
  return planReminders({
    habits,
    doneToday: new Set(over.doneToday ?? []),
    pauses: over.pauses ?? new Map(),
    now: NOW,
    ...(over.cap === undefined ? {} : { cap: over.cap }),
  });
}

const dayOf = (id: string) => id.split(".")[2];

describe("planReminders", () => {
  it("plans today's later time plus 27 more days of both times", () => {
    const items = plan([habit()]);
    expect(items).toHaveLength(55);
    expect(items[0].id).toBe("habits.h1.2026-11-13.2100");
    expect(items[0].at).toEqual(new Date(2026, 10, 13, 21, 0));
    expect(items[1].id).toBe("habits.h1.2026-11-14.0800");
    expect(items[54].id).toBe("habits.h1.2026-12-10.2100");
  });

  it("skips today when the habit is already done today", () => {
    const items = plan([habit()], { doneToday: ["h1"] });
    expect(items).toHaveLength(54);
    expect(items.some((i) => dayOf(i.id) === "2026-11-13")).toBe(false);
    expect(items[0].id).toBe("habits.h1.2026-11-14.0800");
  });

  it("plans a Mondays-only habit on Mondays only", () => {
    const items = plan([habit({ frequency: { kind: "weekdays", days: [1] } })]);
    // Mondays in the window: 11-16, 11-23, 11-30, 12-07.
    expect(items.map((i) => dayOf(i.id))).toEqual([
      "2026-11-16", "2026-11-16", "2026-11-23", "2026-11-23",
      "2026-11-30", "2026-11-30", "2026-12-07", "2026-12-07",
    ]);
    expect(items.every((i) => i.at.getDay() === 1)).toBe(true);
  });

  it("plans nothing on paused days", () => {
    const pauses = new Map([["h1", [{ id: "p", habitId: "h1", from: "2026-11-16", until: "2026-11-20" }]]]);
    const items = plan([habit()], { pauses });
    const days = items.map((i) => dayOf(i.id));
    expect(days.some((d) => d >= "2026-11-16" && d <= "2026-11-20")).toBe(false);
    expect(days).toContain("2026-11-15");
    expect(days).toContain("2026-11-21");
    expect(items).toHaveLength(55 - 10);
  });

  it("plans nothing for an archived habit", () => {
    expect(plan([habit({ archivedAt: 5 })])).toEqual([]);
  });

  it("caps at 400 items, ordered by time", () => {
    const habits = Array.from({ length: 20 }, (_, i) =>
      habit({ id: `h${i}`, reminderTimes: ["07:00", "12:30", "20:00"] }),
    );
    const items = plan(habits);
    expect(items).toHaveLength(400);
    for (let i = 1; i < items.length; i++) {
      expect(items[i].at.getTime()).toBeGreaterThanOrEqual(items[i - 1].at.getTime());
    }
    // Today 20:00 for all 20 habits comes first.
    expect(items.slice(0, 20).every((i) => i.id.endsWith(".2026-11-13.2000"))).toBe(true);
    expect(plan(habits, { cap: 10 })).toHaveLength(10);
  });

  it("keeps local wall-clock times across the DST change", () => {
    // Window from 2027-03-20 crosses 2027-03-28 (Europe) / 2027-03-14 (US); every item stays at 08:00 local.
    const items = planReminders({
      habits: [habit({ reminderTimes: ["08:00"] })],
      doneToday: new Set(),
      pauses: new Map(),
      now: new Date(2027, 2, 20, 9, 0),
    });
    expect(items).toHaveLength(27);
    expect(items.every((i) => i.at.getHours() === 8 && i.at.getMinutes() === 0)).toBe(true);
  });
});

describe("HABIT_REMINDER_CONTENT", () => {
  it("is generic and opens the Habits tab", () => {
    expect(HABIT_REMINDER_CONTENT).toEqual({
      title: "SelfJournal",
      body: "A gentle nudge from SelfJournal.",
      data: { url: "/habits" },
    });
  });
});

function fakeNotifier(state: PermissionState) {
  const calls: string[] = [];
  const scheduled: { id: string; at: Date; content: unknown }[] = [];
  const n: Notifier = {
    permission: async () => state,
    request: async () => state,
    scheduleDaily: async () => {},
    scheduleAt: async (id, at, content) => {
      calls.push(`schedule:${id}`);
      scheduled.push({ id, at, content });
    },
    cancel: async () => {},
    cancelByPrefix: async (prefix) => {
      calls.push(`cancelByPrefix:${prefix}`);
    },
  };
  return { n, calls, scheduled };
}

function source(habits: Habit[], done: string[] = []): ReminderSource {
  return {
    list: async () => habits.filter((h) => h.archivedAt === null),
    doneOn: async () => new Set(done),
    pauses: async () => [],
  };
}

describe("syncHabitReminders", () => {
  it("schedules nothing and cancels nothing without permission", async () => {
    const { n, calls } = fakeNotifier("denied");
    await syncHabitReminders(source([habit()]), n, NOW);
    expect(calls).toEqual([]);
  });

  it("cancels habits.* then schedules every planned item with the generic content", async () => {
    const { n, calls, scheduled } = fakeNotifier("granted");
    await syncHabitReminders(source([habit({ name: "Secret habit" })], ["h1"]), n, NOW);
    expect(calls[0]).toBe("cancelByPrefix:habits.");
    expect(scheduled).toHaveLength(54);
    expect(scheduled.every((s) => s.content === HABIT_REMINDER_CONTENT)).toBe(true);
    expect(JSON.stringify(scheduled.map((s) => s.content))).not.toContain("Secret");
  });

  it("serializes: requests made while a sync runs collapse into one more sync after it", async () => {
    const { n, calls } = fakeNotifier("granted");
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    n.cancelByPrefix = async (prefix) => {
      calls.push(`cancelByPrefix:${prefix}`);
      if (first) {
        first = false;
        await gate;
      }
    };
    const src = source([habit({ reminderTimes: ["21:00"] })]);
    const a = syncHabitReminders(src, n, NOW);
    await new Promise((r) => setImmediate(r));
    const b = syncHabitReminders(src, n, NOW);
    const c = syncHabitReminders(src, n, NOW);
    release();
    await Promise.all([a, b, c]);
    expect(calls.filter((x) => x.startsWith("cancelByPrefix"))).toHaveLength(2);
    // The first sync finished scheduling before the second one cancelled.
    expect(calls.indexOf("cancelByPrefix:habits.", 1)).toBe(1 + 28);
  });
});
