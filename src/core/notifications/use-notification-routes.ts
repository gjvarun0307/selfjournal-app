import * as Notifications from "expo-notifications";
import { router, type Href } from "expo-router";
import { useEffect } from "react";

// Kept outside the hook so a remount (or the cold-start tap arriving again through the listener)
// never routes the same tap twice.
let lastHandled: string | null = null;

function route(response: Notifications.NotificationResponse | null): void {
  const n = response?.notification;
  const url = n?.request.content.data?.url;
  // Only in-app paths: "/habits", never "https://…" or "//host".
  if (!n || typeof url !== "string" || !url.startsWith("/") || url.startsWith("//")) return;
  const key = `${n.request.identifier}@${n.date}`;
  if (key === lastHandled) return;
  lastHandled = key;
  router.push(url as Href);
  Notifications.clearLastNotificationResponse();
}

/**
 * Opens `data.url` when a notification is tapped: the tap that cold-started the app, and taps while it runs.
 * Call once inside the root stack. With the app locked, the push lands behind the lock overlay.
 */
export function useNotificationRoutes(): void {
  useEffect(() => {
    try {
      route(Notifications.getLastNotificationResponse());
    } catch (e) {
      console.warn("Could not read the last notification tap", e);
    }
    const sub = Notifications.addNotificationResponseReceivedListener(route);
    return () => sub.remove();
  }, []);
}
