jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import { AppState, type AppStateStatus } from "react-native";

import type { DayKey } from "@/core/days/days";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { getRecoveryService } from "./recovery-service";

let listener: ((s: AppStateStatus) => void) | null = null;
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
  listener = null;
  remove.mockClear();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_t, l) => {
    listener = l as (s: AppStateStatus) => void;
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

    listener?.("background");
    expect(catchUp).not.toHaveBeenCalled();
    listener?.("active");
    expect(catchUp).toHaveBeenCalledTimes(1);
    await catchUp.mock.results[0].value;
    expect(days).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("removes the AppState listener when Recovery is turned off", async () => {
    const { host } = await setup();
    expect(listener).not.toBeNull();
    await host.setEnabled("recovery", false);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("only warns when a catch-up fails", async () => {
    const { svc } = await setup();
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(svc, "catchUp").mockRejectedValueOnce(new Error("disk"));
    listener?.("active");
    await new Promise((r) => setImmediate(r));
    expect(warn).toHaveBeenCalledWith(expect.any(String), expect.any(Error));
  });
});
