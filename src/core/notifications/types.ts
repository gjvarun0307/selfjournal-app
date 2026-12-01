export type PermissionState = "granted" | "denied" | "undetermined";

export type NotificationContent = { title: string; body: string; data?: Record<string, string> };

export interface Notifier {
  permission(): Promise<PermissionState>;
  request(): Promise<PermissionState>;
  scheduleDaily(id: string, hour: number, minute: number, content: NotificationContent): Promise<void>;
  scheduleAt(id: string, at: Date, content: NotificationContent): Promise<void>;
  /** Schedules each item once at its time, all with the same content. Sets up the channel once for the batch. */
  scheduleManyAt(items: readonly { id: string; at: Date }[], content: NotificationContent): Promise<void>;
  /** The ids of the scheduled notifications that start with `prefix`. */
  scheduledIds(prefix: string): Promise<string[]>;
  cancel(id: string): Promise<void>;
  cancelByPrefix(prefix: string): Promise<void>;
}
