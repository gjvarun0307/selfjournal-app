import type { NotificationContent, Notifier } from "./types";

/**
 * Makes what is scheduled under `prefix` match `items`, changing only what differs. Ids encode what and
 * when, so a planned id that is already scheduled is already right and is never missing, not even for a
 * moment. Stale ids are cancelled first, which keeps the alarm count under the cap.
 */
export async function applyPlan(
  n: Notifier,
  prefix: string,
  items: readonly { id: string; at: Date }[],
  content: NotificationContent,
): Promise<void> {
  const planned = new Set(items.map((r) => r.id));
  const current = new Set(await n.scheduledIds(prefix));
  for (const id of current) if (!planned.has(id)) await n.cancel(id);
  const missing = items.filter((r) => !current.has(r.id));
  if (missing.length > 0) await n.scheduleManyAt(missing, content);
}
