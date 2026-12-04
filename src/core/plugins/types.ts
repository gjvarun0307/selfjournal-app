import type { Db } from "@/core/db/types";
import type { Migration } from "@/core/db/migrations";
import type { EventBus } from "@/core/events/bus";
import type { AppEvents, EventHandler } from "@/core/events/types";
import type { AppSettings } from "@/core/settings/app-settings";
import type { EntryTypeDefinition } from "@/core/entry-types/types";
import type { MediaStore } from "@/core/media/types";
import type { ReminderSetting } from "@/core/notifications/reminder-setting";
import type { ComponentType } from "react";
import type { RewardSource, RewardsContribution } from "@/core/rewards/types";
import type { StickerContribution, StickerSource } from "@/core/stickers/types";
import type { LifeStatsContribution, LifeStatsSource } from "@/core/lifestats/types";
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

/** Read-only view of every plugin, for plugins (Gamification) that need to see the others' contributions. */
export interface PluginDirectory {
  /** Every plugin with `rewards`, in plugin order, with `enabled`. */
  rewardSources(): RewardSource[];
  /** Every plugin with `lifeStats`, in plugin order, with `enabled`. */
  lifeStatsSources(): LifeStatsSource[];
  /** Every plugin with `stickers`, in plugin order, with `enabled`. */
  stickerSources(): StickerSource[];
  /** Called once start has activated every enabled plugin, and after any plugin is turned on or off. */
  subscribe(listener: () => void): () => void;
}

export interface PluginContext {
  pluginId: string;
  db: Db;
  bus: PluginBus;
  /** Private to the plugin: keys are stored under `plugin.<id>.`. */
  settings: AppSettings;
  /** Shared encrypted photo store. Commit imported ids inside your own transaction. */
  media: MediaStore;
  plugins: PluginDirectory;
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
  /** XP rules and achievements. Ids must be `<pluginId>.<name>`. */
  rewards?: RewardsContribution;
  /** Stat actions Life stats can turn into points. Ids must be `<pluginId>.<name>`. */
  lifeStats?: LifeStatsContribution;
  /** Stickers for the Journal canvas tray. */
  stickers?: StickerContribution;
  /** A section on the Me screen while the plugin is on; sorted by `order`. */
  meSection?: { order: number; component: ComponentType };
  /** Rendered above the app (inside the lock gate) while the plugin is on. */
  overlay?: ComponentType;
  /** Subscribe via `ctx.bus.on` (dropped automatically on disable). A returned cleanup is only for other resources. */
  activate?(ctx: PluginContext): (() => void) | void;
}
