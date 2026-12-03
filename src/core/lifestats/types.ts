import type { DayKey } from "@/core/days/days";
import type { AppEvents } from "@/core/events/types";
import type { PluginContext } from "@/core/plugins/types";

/** Which default stat a target most naturally feeds (used for suggestions). */
export type StatHint = "discipline" | "body" | "mind" | "heart" | "craft";

export interface StatAction<K extends keyof AppEvents = keyof AppEvents> {
  /** "<pluginId>.<name>", e.g. "habits.tick". */
  id: string;
  event: K;
  /** Positive integer. */
  points: number;
  /** Which target the action is about, e.g. the habit id. */
  target(p: AppEvents[K]): string;
  /** Unique per action, e.g. `${habitId}:${day}`: a gain is stored once per key. */
  key(p: AppEvents[K]): string;
  /** The day the action belongs to. */
  day(p: AppEvents[K]): DayKey;
}

/** Typed helper: checks the action against its event's payload, returns it widened. */
export function statAction<K extends keyof AppEvents>(a: StatAction<K>): StatAction {
  return a as unknown as StatAction;
}

export interface StatTarget {
  actionId: string;
  id: string;
  label: string;
  emoji: string;
  hint?: StatHint;
  archived?: boolean;
}

export interface LifeStatsContribution {
  actions: StatAction[];
  /** Reads only the plugin's own tables. */
  targets(ctx: PluginContext): Promise<StatTarget[]>;
  /** Events after which Life stats looks for new targets to suggest. */
  suggestOn?: (keyof AppEvents)[];
}

export interface LifeStatsSource {
  pluginId: string;
  pluginName: string;
  enabled: boolean;
  lifeStats: LifeStatsContribution;
  /** Bound to the plugin's own context. */
  targets(): Promise<StatTarget[]>;
}
