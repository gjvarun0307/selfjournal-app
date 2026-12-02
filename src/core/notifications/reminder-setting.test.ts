import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { askOnce, readReminderSetting, writeReminderSetting } from "./reminder-setting";
import type { Notifier, PermissionState } from "./types";

const DEFAULTS = { enabled: true, hour: 20, minute: 0 };

async function freshSettings() {
  const services = createTestServices();
  await new PluginHost([], services, { onError: jest.fn() }).start();
  return services.settings;
}

function fakeNotifier(initial: PermissionState, afterRequest: PermissionState = "granted") {
  let state = initial;
  const request = jest.fn(async () => {
    state = afterRequest;
    return state;
  });
  const n = { permission: async () => state, request } as unknown as Notifier;
  return { n, request };
}

describe("reminder setting", () => {
  it("reads the defaults when nothing is stored", async () => {
    expect(await readReminderSetting(await freshSettings(), DEFAULTS)).toEqual(DEFAULTS);
    expect(await readReminderSetting(await freshSettings(), { enabled: false, hour: 7, minute: 30 })).toEqual({
      enabled: false,
      hour: 7,
      minute: 30,
    });
  });

  it("stores the switch and zero-padded time and reads them back", async () => {
    const settings = await freshSettings();
    const r = { enabled: false, hour: 7, minute: 5 };
    await writeReminderSetting(settings, r);
    expect(await settings.get("reminder.enabled")).toBe("0");
    expect(await settings.get("reminder.time")).toBe("07:05");
    expect(await readReminderSetting(settings, DEFAULTS)).toEqual(r);
  });

  it("falls back to the default time when the stored one is malformed", async () => {
    const settings = await freshSettings();
    await settings.set("reminder.time", "07:5x");
    expect(await readReminderSetting(settings, DEFAULTS)).toEqual(DEFAULTS);
    await settings.set("reminder.time", "25:00");
    expect((await readReminderSetting(settings, DEFAULTS)).hour).toBe(20);
  });

  it("askOnce requests only when undetermined and not asked before", async () => {
    const settings = await freshSettings();
    const { n, request } = fakeNotifier("undetermined");
    const runPrompt = jest.fn((p: () => Promise<unknown>) => p());
    await askOnce(settings, n, runPrompt as never);
    expect(runPrompt).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    expect(await settings.get("reminder.asked")).toBe("1");
  });

  it("askOnce never asks twice, even when permission stays undetermined", async () => {
    const settings = await freshSettings();
    const { n, request } = fakeNotifier("undetermined", "undetermined");
    const runPrompt = jest.fn((p: () => Promise<unknown>) => p());
    await askOnce(settings, n, runPrompt as never);
    await askOnce(settings, n, runPrompt as never);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("askOnce does not prompt when permission is already decided", async () => {
    const { n, request } = fakeNotifier("denied");
    const runPrompt = jest.fn((p: () => Promise<unknown>) => p());
    await askOnce(await freshSettings(), n, runPrompt as never);
    expect(runPrompt).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});
