jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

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

import { AppState, type AppStateStatus } from "react-native";

import type { DayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { expoNotifier } from "@/core/notifications/notifier";

import { getRecoveryService } from "./recovery-service";
import { recoveryRemindersSettled } from "./reminders";

const scheduled: Map<string, Date> = jest.requireMock("@/core/notifications/notifier").mockScheduled;
const notifier = jest.mocked(expoNotifier);
const recoveryIds = () => [...scheduled.keys()].filter((id) => id.startsWith("recovery."));

// Every plugin's AppState listener (Recovery's and Gamification's), so firing reaches Recovery's.
let listeners: ((s: AppStateStatus) => void)[] = [];
const fire = (s: AppStateStatus) => {
  for (const l of listeners) l(s);
};
const remove = jest.fn();

beforeEach(() => {
  // Only Date is faked, so promises and the DB run normally.
  jest.useFakeTimers({
    now: new Date(2026, 11, 1, 12, 0),
    doNotFake: [
      "hrtime", "nextTick", "performance", "queueMicrotask", "requestAnimationFrame", "cancelAnimationFrame",
      "requestIdleCallback", "cancelIdleCallback", "setImmediate", "clearImmediate", "setInterval",
      "clearInterval", "setTimeout", "clearTimeout",
    ],
  });
  listeners = [];
  remove.mockClear();
  scheduled.clear();
  jest.clearAllMocks();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_t, l) => {
    listeners.push(l as (s: AppStateStatus) => void);
    return { remove } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function setup() {
  const services = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, services, { onError: jest.fn() });
  await host.start();
  const svc = getRecoveryService(host.contextFor("recovery"));
  await svc.catchUp();
  await recoveryRemindersSettled();
  const days: DayKey[] = [];
  services.bus.on("recovery.cleanDay", ({ day }) => {
    days.push(day);
  });
  return { host, svc, days };
}

describe("recovery plugin activate", () => {
  it("catches up when the app becomes active, not on other changes", async () => {
    const { svc, days } = await setup();
    await svc.create({ name: "Alcohol", emoji: "🍷", startedOn: "2026-11-01", history: null, wins: [] });
    const catchUp = jest.spyOn(svc, "catchUp");
    jest.setSystemTime(new Date(2026, 11, 3, 9, 0));

    fire("background");
    expect(catchUp).not.toHaveBeenCalled();
    fire("active");
    expect(catchUp).toHaveBeenCalledTimes(1);
    await catchUp.mock.results[0].value;
    expect(days).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("removes the AppState listener when Recovery is turned off", async () => {
    const { host } = await setup();
    expect(listeners.length).toBeGreaterThan(0);
    await host.setEnabled("recovery", false);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("only warns when a catch-up fails", async () => {
    const { svc } = await setup();
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(svc, "catchUp").mockRejectedValueOnce(new Error("disk"));
    fire("active");
    await new Promise((r) => setImmediate(r));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("[Recovery]"), expect.any(Error));
  });
});

describe("recovery plugin reminders", () => {
  const behaviour = { name: "Alcohol", emoji: "🍷", startedOn: "2026-11-01", history: null, wins: [] };

  it("schedules once a behaviour exists, and nothing before", async () => {
    const { svc } = await setup();
    expect(recoveryIds()).toEqual([]);
    await svc.create(behaviour);
    await recoveryRemindersSettled();
    expect(recoveryIds()).toHaveLength(28);
    expect(scheduled.get("recovery.2026-12-01.2100")).toEqual(new Date(2026, 11, 1, 21, 0));
  });

  it("opening Recovery cancels only today's reminder", async () => {
    const { svc } = await setup();
    await svc.create(behaviour);
    await recoveryRemindersSettled();
    notifier.cancel.mockClear();
    await svc.markOpened("2026-12-01");
    await recoveryRemindersSettled();
    expect(notifier.cancel.mock.calls).toEqual([["recovery.2026-12-01.2100"]]);
    expect(recoveryIds()).toHaveLength(27);
  });

  it("turning Recovery off cancels the recovery. prefix", async () => {
    const { host, svc } = await setup();
    await svc.create(behaviour);
    await recoveryRemindersSettled();
    await host.setEnabled("recovery", false);
    await recoveryRemindersSettled();
    expect(notifier.cancelByPrefix).toHaveBeenCalledWith("recovery.");
    expect(recoveryIds()).toEqual([]);
  });
});
