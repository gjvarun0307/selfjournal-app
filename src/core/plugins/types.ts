import type { Db } from "@/core/db/types";
import type { Migration } from "@/core/db/migrations";
import type { EventBus } from "@/core/events/bus";
import type { AppEvents, EventHandler } from "@/core/events/types";
import type { AppSettings } from "@/core/settings/app-settings";
import type { EntryTypeDefinition } from "@/core/entry-types/types";
import type { MediaStore } from "@/core/media/types";
import type { ReminderSetting } from "@/core/notifications/reminder-setting";
import type { TabRoute } from "./tab-routes";

/** Event bus as a plugin sees it: the host owns the subscriptions and drops them when the plugin is turned off. */
export interface PluginBus {
  on<K extends keyof AppEvents>(type: K, handler: EventHandler<K>): () => void;
  emit<K extends keyof AppEvents>(type: K, payload: AppEvents[K]): Promise<void>;
}

/** Shared services the host is built from. */
export interface CoreServices {
  db: Db;
  bus: EventBus;
  settings: AppSettings;
  media: MediaStore;
}

export interface PluginContext {
  pluginId: string;
  db: Db;
  bus: PluginBus;
  /** Private to the plugin: keys are stored under `plugin.<id>.`. */
  settings: AppSettings;
  /** Shared encrypted photo store. Commit imported ids inside your own transaction. */
  media: MediaStore;
}

export interface PluginTab {
  route: TabRoute;
  title: string;
  icon: string;
  order: number;
}

/** A reminder the plugin lets the user tune on Settings > Reminders. Values live in the plugin's own settings. */
export interface ReminderContribution {
  title: string;
  note: string;
  defaults: ReminderSetting;
  /** Re-plans the plugin's notifications from its stored setting (and cancels them when it is off). */
  sync(ctx: PluginContext): Promise<void>;
}

export interface PluginDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  migrations?: Migration[];
  tab?: PluginTab;
  /** Entry types this plugin contributes. Ids must be `<pluginId>.<name>`. */
  entryTypes?: EntryTypeDefinition[];
  reminder?: ReminderContribution;
  /** Subscribe via `ctx.bus.on` (dropped automatically on disable). A returned cleanup is only for other resources. */
  activate?(ctx: PluginContext): (() => void) | void;
}
