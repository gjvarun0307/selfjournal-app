import type { DayKey } from "@/core/days/days";
import type { AppEvents } from "@/core/events/types";
import type { PluginContext } from "@/core/plugins/types";

export type Tier = "bronze" | "silver" | "gold" | "platinum";

export interface XpRule<K extends keyof AppEvents = keyof AppEvents> {
  /** "<pluginId>.<name>", e.g. "habits.done". */
  id: string;
  event: K;
  /** Positive integer. */
  xp: number;
  /** Unique per action within the rule, e.g. `${habitId}:${day}`. */
  key(p: AppEvents[K]): string;
  /** The day the action belongs to; default: today. */
  day?(p: AppEvents[K]): DayKey;
  /** Max awards of this rule per `day`. */
  dailyCap?: number;
  /** Award only if day >= today - (pastDays - 1). */
  pastDays?: number;
}

/** Typed helper: checks the rule against its event's payload, returns it widened. */
export function xpRule<K extends keyof AppEvents>(r: XpRule<K>): XpRule {
  return r as unknown as XpRule;
}

export interface AchievementDef {
  /** "<pluginId>.<name>", never "<pluginId>.platinum". */
  id: string;
  title: string;
  description: string;
  /** One emoji. */
  icon: string;
  tier: Exclude<Tier, "platinum">;
  hidden?: boolean;
  /** Unlocked when best(measure) >= target; target >= 1. */
  measure: string;
  target: number;
}

export interface RewardsContribution {
  xp: XpRule[];
  achievements: AchievementDef[];
  recheckOn?: (keyof AppEvents)[];
  measure(ctx: PluginContext): Promise<Record<string, number>>;
  platinum?: { title: string; description: string; icon: string };
  /** Unlocks (platinum too) still count, emit and show in the trophy case, but never as a banner. */
  quiet?: boolean;
}

export interface RewardSource {
  pluginId: string;
  pluginName: string;
  enabled: boolean;
  rewards: RewardsContribution;
  /** Bound to the plugin's own context. */
  measure(): Promise<Record<string, number>>;
}
