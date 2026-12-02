// Tests run in Europe/London (jest-global-setup.js), so the DST test crosses a real change on any machine.
import type { Notifier, PermissionState } from "@/core/notifications/types";

import {
  cancelHabitReminders,
  HABIT_REMINDER_CONTENT,
  planReminders,
  syncHabitReminders,
  type ReminderSource,
} from "./reminders";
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

const dayOf = (id: string) => id.split(".")[1];

describe("planReminders", () => {
  it("plans today's later time plus 27 more days of both times", () => {
    const items = plan([habit()]);
    expect(items).toHaveLength(55);
    expect(items[0].id).toBe("habits.2026-11-13.2100");
    expect(items[0].at).toEqual(new Date(2026, 10, 13, 21, 0));
    expect(items[1].id).toBe("habits.2026-11-14.0800");
    expect(items[54].id).toBe("habits.2026-12-10.2100");
  });

  it("skips today when the habit is already done today", () => {
    const items = plan([habit()], { doneToday: ["h1"] });
    expect(items).toHaveLength(54);
    expect(items.some((i) => dayOf(i.id) === "2026-11-13")).toBe(false);
    expect(items[0].id).toBe("habits.2026-11-14.0800");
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
    const times = Array.from({ length: 15 }, (_, i) => `${String(8 + i).padStart(2, "0")}:00`);
    const items = plan([habit({ reminderTimes: times })]);
    expect(items).toHaveLength(400);
    for (let i = 1; i < items.length; i++) {
      expect(items[i].at.getTime()).toBeGreaterThanOrEqual(items[i - 1].at.getTime());
    }
    // Today's three later slots (20:00, 21:00, 22:00) come first.
    expect(items.slice(0, 3).map((i) => i.id)).toEqual([
      "habits.2026-11-13.2000", "habits.2026-11-13.2100", "habits.2026-11-13.2200",
    ]);
    expect(plan([habit()], { cap: 10 })).toHaveLength(10);
  });

  describe("one alarm per time slot", () => {
    const MORNING = new Date(2026, 10, 13, 7, 0);
    const slots = (habits: Habit[], doneToday: string[] = []) =>
      planReminders({ habits, doneToday: new Set(doneToday), pauses: new Map(), now: MORNING });
    const a = habit({ id: "a", reminderTimes: ["09:00"] });
    const b = habit({ id: "b", reminderTimes: ["09:00"] });

    it("two habits at the same time share one slot", () => {
      const items = slots([a, b]);
      expect(items).toHaveLength(28);
      expect(items.filter((i) => i.id === "habits.2026-11-13.0900")).toHaveLength(1);
    });

    it("today's slot stays while any habit at that time is not done", () => {
      expect(slots([a, b], ["a"]).map((i) => i.id)).toContain("habits.2026-11-13.0900");
    });

    it("today's slot goes once every habit at that time is done", () => {
      const items = slots([a, b], ["a", "b"]);
      expect(items).toHaveLength(27);
      expect(items.some((i) => i.id === "habits.2026-11-13.0900")).toBe(false);
    });

    it("a third habit at another time adds its own slots", () => {
      expect(slots([a, b, habit({ id: "c", reminderTimes: ["18:00"] })])).toHaveLength(56);
    });
  });

  it("keeps local wall-clock times across the DST change", () => {
    // The window from 2027-03-20 crosses 2027-03-28, when London moves to BST; every item stays at 08:00 local.
    const items = planReminders({
      habits: [habit({ reminderTimes: ["08:00"] })],
      doneToday: new Set(),
      pauses: new Map(),
      now: new Date(2027, 2, 20, 9, 0),
    });
    expect(items).toHaveLength(27);
    // The window really crosses a change: the UTC offset differs between the first and last reminder.
    expect(items[0].at.getTimezoneOffset()).not.toBe(items[26].at.getTimezoneOffset());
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

function fakeNotifier(state: PermissionState, already: string[] = []) {
  const calls: string[] = [];
  const scheduled: { id: string; at: Date; content: unknown }[] = [];
  // What the OS has scheduled right now, other plugins' ids included.
  const live = new Set<string>(["journal.daily-reminder", ...already]);
  const n: Notifier = {
    permission: async () => state,
    request: async () => state,
    scheduleDaily: async () => {},
    scheduleAt: async (id, at, content) => {
      calls.push(`schedule:${id}`);
      scheduled.push({ id, at, content });
      live.add(id);
    },
    scheduleManyAt: async (items, content) => {
      calls.push(`batch:${items.length}`);
      for (const { id, at } of items) {
        calls.push(`schedule:${id}`);
        scheduled.push({ id, at, content });
        live.add(id);
      }
    },
    scheduledIds: async (prefix) => {
      calls.push(`scheduledIds:${prefix}`);
      return [...live].filter((id) => id.startsWith(prefix));
    },
    cancel: async (id) => {
      calls.push(`cancel:${id}`);
      live.delete(id);
    },
    cancelByPrefix: async (prefix) => {
      calls.push(`cancelByPrefix:${prefix}`);
      for (const id of [...live]) if (id.startsWith(prefix)) live.delete(id);
    },
  };
  const reset = () => {
    calls.length = 0;
    scheduled.length = 0;
  };
  return { n, calls, scheduled, live, reset };
}

function source(habits: Habit[], done: string[] = []): ReminderSource {
  return {
    list: async () => habits.filter((h) => h.archivedAt === null),
    doneOn: async () => new Set(done),
    pauses: async () => [],
  };
}

const changes = (calls: string[]) => calls.filter((c) => c.startsWith("schedule:") || c.startsWith("cancel"));

describe("syncHabitReminders", () => {
  it("schedules nothing and cancels nothing without permission", async () => {
    const { n, calls } = fakeNotifier("denied");
    await syncHabitReminders(source([habit()]), n, NOW);
    expect(calls).toEqual([]);
  });

  it("schedules every planned item with the generic content, in one batch", async () => {
    const { n, calls, scheduled } = fakeNotifier("granted");
    await syncHabitReminders(source([habit({ name: "Secret habit" })], ["h1"]), n, NOW);
    expect(calls[0]).toBe("scheduledIds:habits.");
    expect(calls.filter((c) => c.startsWith("batch:"))).toEqual(["batch:54"]);
    expect(scheduled).toHaveLength(54);
    expect(scheduled.every((s) => s.content === HABIT_REMINDER_CONTENT)).toBe(true);
    expect(JSON.stringify(scheduled.map((s) => s.content))).not.toContain("Secret");
  });

  it("with an unchanged plan, schedules nothing and cancels nothing", async () => {
    const { n, calls, reset } = fakeNotifier("granted");
    const src = source([habit()]);
    await syncHabitReminders(src, n, NOW);
    reset();
    await syncHabitReminders(src, n, NOW);
    expect(calls).toEqual(["scheduledIds:habits."]);
  });

  it("a tick cancels exactly today's later reminder and nothing else", async () => {
    const { n, calls, live, reset } = fakeNotifier("granted");
    const h = habit();
    await syncHabitReminders(source([h]), n, NOW);
    reset();
    await syncHabitReminders(source([h], ["h1"]), n, NOW);
    expect(changes(calls)).toEqual(["cancel:habits.2026-11-13.2100"]);
    expect(live.has("journal.daily-reminder")).toBe(true);
  });

  it("a new reminder time schedules only the new ids", async () => {
    const { n, calls, reset } = fakeNotifier("granted");
    await syncHabitReminders(source([habit()]), n, NOW);
    reset();
    await syncHabitReminders(source([habit({ reminderTimes: ["08:00", "12:00", "21:00"] })]), n, NOW);
    const changed = changes(calls);
    // Today's 12:00 has gone, so 27 days from tomorrow.
    expect(changed).toHaveLength(27);
    expect(changed.every((c) => c.startsWith("schedule:habits.") && c.endsWith(".1200"))).toBe(true);
  });

  it("a moved time cancels the old ids before scheduling the new ones", async () => {
    const { n, calls, live, reset } = fakeNotifier("granted");
    await syncHabitReminders(source([habit({ reminderTimes: ["21:00"] })]), n, NOW);
    reset();
    await syncHabitReminders(source([habit({ reminderTimes: ["21:30"] })]), n, NOW);
    const changed = changes(calls);
    expect(changed.slice(0, 28).every((c) => c.startsWith("cancel:") && c.endsWith(".2100"))).toBe(true);
    expect(changed.slice(28).every((c) => c.startsWith("schedule:") && c.endsWith(".2130"))).toBe(true);
    expect(changed).toHaveLength(56);
    expect([...live].filter((id) => id.startsWith("habits."))).toHaveLength(28);
  });

  it("makes at most one batched schedule call (one channel check) per sync", async () => {
    const { n, calls } = fakeNotifier("granted", ["habits.gone.2026-11-14.0800"]);
    await syncHabitReminders(source([habit(), habit({ id: "h2" })]), n, NOW);
    expect(calls.filter((c) => c.startsWith("batch:"))).toEqual(["batch:55"]);
    expect(calls).toContain("cancel:habits.gone.2026-11-14.0800");
  });

  it("serializes: requests made while a sync runs collapse into one more sync after it", async () => {
    const { n, calls } = fakeNotifier("granted");
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    const read = n.scheduledIds;
    n.scheduledIds = async (prefix) => {
      const ids = await read(prefix);
      if (first) {
        first = false;
        await gate;
      }
      return ids;
    };
    const src = source([habit({ reminderTimes: ["21:00"] })]);
    const a = syncHabitReminders(src, n, NOW);
    await new Promise((r) => setImmediate(r));
    const b = syncHabitReminders(src, n, NOW);
    const c = syncHabitReminders(src, n, NOW);
    release();
    await Promise.all([a, b, c]);
    expect(calls.filter((x) => x.startsWith("scheduledIds"))).toHaveLength(2);
    // The first sync finished scheduling before the second one read what's scheduled.
    expect(calls.indexOf("scheduledIds:habits.", 1)).toBe(1 + 1 + 28);
    // The second sync found everything in place.
    expect(calls.slice(1 + 1 + 28 + 1)).toEqual([]);
  });

  it("cancels a scheduled old-format per-habit id", async () => {
    const { n, calls } = fakeNotifier("granted", ["habits.h1.2026-11-13.0900"]);
    await syncHabitReminders(source([habit()]), n, NOW);
    expect(calls).toContain("cancel:habits.h1.2026-11-13.0900");
  });

  it("cancelHabitReminders cancels every habits.* id", async () => {
    const { n, live } = fakeNotifier("granted", ["habits.x.2026-11-14.0800"]);
    await cancelHabitReminders(n);
    expect([...live]).toEqual(["journal.daily-reminder"]);
  });
});
