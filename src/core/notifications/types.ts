export type PermissionState = "granted" | "denied" | "undetermined";

export type NotificationContent = { title: string; body: string; data?: Record<string, string> };

export interface Notifier {
  permission(): Promise<PermissionState>;
  request(): Promise<PermissionState>;
  scheduleDaily(id: string, hour: number, minute: number, content: NotificationContent): Promise<void>;
  scheduleAt(id: string, at: Date, content: NotificationContent): Promise<void>;
  cancel(id: string): Promise<void>;
  cancelByPrefix(prefix: string): Promise<void>;
}
