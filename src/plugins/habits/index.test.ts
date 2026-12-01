// Habits' activate/deactivate drive its reminders through the shared notifier, replaced here by an in-memory fake.
let mockUuid = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${++mockUuid}` }));

jest.mock("@/core/notifications/notifier", () => {
  const scheduled = new Map<string, Date>();
  return {
    mockScheduled: scheduled,
    expoNotifier: {
      permission: jest.fn(async () => "granted"),
      request: jest.fn(async () => "granted"),
      scheduleDaily: jest.fn(async () => {}),
      scheduleAt: jest.fn(async (id: string, at: Date) => {
        scheduled.set(id, at);
      }),
      scheduleManyAt: jest.fn(async (items: { id: string; at: Date }[]) => {
        for (const { id, at } of items) scheduled.set(id, at);
      }),
      scheduledIds: jest.fn(async (prefix: string) => [...scheduled.keys()].filter((id) => id.startsWith(prefix))),
      cancel: jest.fn(async (id: string) => {
        scheduled.delete(id);
      }),
      cancelByPrefix: jest.fn(async (prefix: string) => {
        for (const id of [...scheduled.keys()]) if (id.startsWith(prefix)) scheduled.delete(id);
      }),
    },
  };
});

import { expoNotifier } from "@/core/notifications/notifier";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { getHabitsService } from "./habits-service";
import { remindersSettled } from "./reminders";
import type { HabitInput } from "./types";

const scheduled: Map<string, Date> = jest.requireMock("@/core/notifications/notifier").mockScheduled;
const notifier = jest.mocked(expoNotifier);

const habitIds = () => [...scheduled.keys()].filter((id) => id.startsWith("habits."));

function input(over: Partial<HabitInput> = {}): HabitInput {
  return {
    name: "Piano",
    emoji: "🎹",
    tint: "sage",
    frequency: { kind: "daily" },
    timeOfDay: "any",
    tinyVersion: null,
    why: null,
    startedOn: "2026-11-01",
    reminderTimes: ["21:00"],
    ...over,
  };
}

beforeEach(() => {
  // Friday 2026-11-13, 19:00. Only Date is faked, so promises and the DB run normally.
  jest.useFakeTimers({
    now: new Date(2026, 10, 13, 19, 0),
    doNotFake: [
      "hrtime", "nextTick", "performance", "queueMicrotask", "requestAnimationFrame", "cancelAnimationFrame",
      "requestIdleCallback", "cancelIdleCallback", "setImmediate", "clearImmediate", "setInterval",
      "clearInterval", "setTimeout", "clearTimeout",
    ],
  });
  scheduled.clear();
  // The journal's daily reminder lives alongside; Habits must never touch it.
  scheduled.set("journal.daily-reminder", new Date(2026, 10, 13, 20, 0));
  jest.clearAllMocks();
});

afterEach(() => {
  jest.useRealTimers();
});

async function setup() {
  const host = new PluginHost(ALL_PLUGINS, createTestServices(), { onError: jest.fn() });
  await host.start();
  await remindersSettled();
  const svc = getHabitsService(host.contextFor("habits"));
  return { host, svc };
}

describe("habits plugin reminders", () => {
  it("plans reminders on enable and on every change", async () => {
    const { svc } = await setup();
    expect(habitIds()).toEqual([]);
    const h = await svc.create(input());
    await remindersSettled();
    expect(habitIds()).toHaveLength(28);
    expect(habitIds()).toContain(`habits.2026-11-13.2100`);
    expect(notifier.scheduleManyAt).toHaveBeenLastCalledWith(
      expect.arrayContaining([{ id: `habits.2026-11-13.2100`, at: new Date(2026, 10, 13, 21, 0) }]),
      { title: "SelfJournal", body: "A gentle nudge from SelfJournal.", data: { url: "/habits" } },
    );
  });

  it("a check re-syncs without today's item", async () => {
    const { svc } = await setup();
    const h = await svc.create(input());
    await remindersSettled();
    jest.clearAllMocks();
    await svc.check(h.id, "2026-11-13");
    await remindersSettled();
    // Only today's reminder changes: nothing else is cancelled or scheduled again.
    expect(notifier.cancel.mock.calls).toEqual([[`habits.2026-11-13.2100`]]);
    expect(notifier.cancelByPrefix).not.toHaveBeenCalled();
    expect(notifier.scheduleManyAt).not.toHaveBeenCalled();
    expect(habitIds()).toHaveLength(27);
    expect(habitIds()).not.toContain(`habits.2026-11-13.2100`);
    expect(habitIds()).toContain(`habits.2026-11-14.2100`);
  });

  it("disabling cancels habits.* only; re-enabling plans again", async () => {
    const { host, svc } = await setup();
    await svc.create(input());
    await remindersSettled();
    expect(habitIds()).toHaveLength(28);

    await host.setEnabled("habits", false);
    await remindersSettled();
    expect(notifier.cancelByPrefix).toHaveBeenLastCalledWith("habits.");
    expect(habitIds()).toEqual([]);
    expect(scheduled.has("journal.daily-reminder")).toBe(true);

    // While off, a change made by the shared service doesn't plan anything.
    notifier.scheduleManyAt.mockClear();
    await svc.create(input({ name: "Walk", reminderTimes: ["20:00"] }));
    await remindersSettled();
    expect(notifier.scheduleManyAt).not.toHaveBeenCalled();

    await host.setEnabled("habits", true);
    await remindersSettled();
    expect(habitIds()).toHaveLength(56);
  });

  it("a sync still running when Habits is turned off can't leave reminders behind", async () => {
    const { host, svc } = await setup();
    await svc.create(input());
    await remindersSettled();
    // Slow down scheduling so the disable lands mid-sync.
    notifier.scheduleManyAt.mockImplementation(async (items: readonly { id: string; at: Date }[]) => {
      for (const { id, at } of items) {
        await new Promise((r) => setImmediate(r));
        scheduled.set(id, at);
      }
    });
    await svc.create(input({ name: "Walk", reminderTimes: ["20:00"] }));
    await new Promise((r) => setImmediate(r));
    await host.setEnabled("habits", false);
    await remindersSettled();
    expect(habitIds()).toEqual([]);
  });

  it("schedules nothing when notifications aren't allowed", async () => {
    notifier.permission.mockResolvedValue("denied");
    try {
      const { svc } = await setup();
      await svc.create(input());
      await remindersSettled();
      expect(notifier.scheduleManyAt).not.toHaveBeenCalled();
      expect(notifier.cancel).not.toHaveBeenCalled();
      expect(notifier.cancelByPrefix).not.toHaveBeenCalled();
    } finally {
      notifier.permission.mockResolvedValue("granted");
    }
  });
});
