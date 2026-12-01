import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import type { NotificationContent, Notifier, PermissionState } from "./types";

export const CHANNEL_ID = "reminders";

// Nothing pops up while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: "Reminders",
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/** A one-off reminder at `at` on the reminders channel. The caller makes sure the channel exists. */
async function scheduleDate(id: string, at: Date, content: NotificationContent): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: { title: content.title, body: content.body, ...(content.data ? { data: content.data } : {}) },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
  });
}

async function idsWithPrefix(prefix: string): Promise<string[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.map((n) => n.identifier).filter((id) => id.startsWith(prefix));
}

export function toState(r: { status: string; canAskAgain: boolean }): PermissionState {
  if (r.status === "granted") return "granted";
  // Android 13+ reports "denied" before the first ask; canAskAgain tells the cases apart.
  return r.canAskAgain ? "undetermined" : "denied";
}

export const expoNotifier: Notifier = {
  async permission() {
    return toState(await Notifications.getPermissionsAsync());
  },
  async request() {
    await ensureChannel();
    return toState(await Notifications.requestPermissionsAsync());
  },
  async scheduleDaily(id, hour, minute, content) {
    await ensureChannel();
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title: content.title, body: content.body, ...(content.data ? { data: content.data } : {}) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL_ID },
    });
  },
  async scheduleAt(id, at, content) {
    await ensureChannel();
    await scheduleDate(id, at, content);
  },
  async scheduleManyAt(items, content) {
    if (items.length === 0) return;
    await ensureChannel();
    for (const { id, at } of items) await scheduleDate(id, at, content);
  },
  async scheduledIds(prefix) {
    return idsWithPrefix(prefix);
  },
  async cancelByPrefix(prefix) {
    const ids = await idsWithPrefix(prefix);
    await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  },
  async cancel(id) {
    await Notifications.cancelScheduledNotificationAsync(id);
  },
};
