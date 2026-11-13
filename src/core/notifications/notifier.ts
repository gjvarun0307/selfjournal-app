import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import type { Notifier, PermissionState } from "./types";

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
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title: content.title, body: content.body, ...(content.data ? { data: content.data } : {}) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
    });
  },
  async cancelByPrefix(prefix) {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      all.filter((n) => n.identifier.startsWith(prefix)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );
  },
  async cancel(id) {
    await Notifications.cancelScheduledNotificationAsync(id);
  },
};
