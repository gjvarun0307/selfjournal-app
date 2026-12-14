import { AppState } from "react-native";

import type { DayKey } from "@/core/days/days";
import type { PluginDefinition } from "@/core/plugins/types";
import type { Tier } from "@/core/rewards/types";

import { getGamificationService } from "./gamification-service";
import { GamificationMeSection } from "./screens/me-section";
import { UnlockBanner } from "./screens/unlock-banner";

declare module "@/core/events/types" {
  // Emitted (and awaited) from inside Gamification's queue: a handler must never await gamificationSettled() or queued work.
  interface AppEvents {
    /** After the unlock commits. `day` is the day it happened. */
    "gamification.unlocked": { achievementId: string; pluginId: string; tier: Tier; day: DayKey };
    /** After the XP that crossed into `level` commits. */
    "gamification.levelUp": { level: number };
  }
}

export const gamificationPlugin: PluginDefinition = {
  id: "gamification",
  name: "Gamification",
  description: "XP, levels and trophies for what you already do. It only ever goes up.",
  icon: "trophy",
  meSection: { order: 10, component: GamificationMeSection },
  overlay: UnlockBanner,
  stickers: {
    // Every unlock, newest first; quiet and platinum ones too. They are the user's own earnings.
    async list(ctx) {
      const unlocks = await getGamificationService(ctx).unlocks();
      return unlocks.map((u) => ({ id: u.achievementId, emoji: u.icon, label: u.title, tier: u.tier, day: u.day }));
    },
  },
  migrations: [
    {
      id: "gamification:001",
      up: `CREATE TABLE gamification_awards (key TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('xp', 'unlock')),
  plugin_id TEXT NOT NULL, rule_id TEXT NOT NULL, xp INTEGER NOT NULL, day TEXT NOT NULL,
  title TEXT, tier TEXT, icon TEXT, created_at INTEGER NOT NULL);
CREATE INDEX gamification_awards_rule_day ON gamification_awards (rule_id, day);
CREATE TABLE gamification_progress (plugin_id TEXT NOT NULL, measure TEXT NOT NULL, best REAL NOT NULL,
  updated_at INTEGER NOT NULL, PRIMARY KEY (plugin_id, measure));`,
    },
  ],
  activate(ctx) {
    const svc = getGamificationService(ctx);
    // Handlers only queue the work and return (D5): the emitter never waits on an award or a measure.
    for (const source of ctx.plugins.rewardSources()) {
      const { pluginId, rewards } = source;
      for (const rule of rewards.xp) {
        ctx.bus.on(rule.event, (p) => {
          void svc.award(rule, pluginId, p);
        });
      }
      for (const ev of rewards.recheckOn ?? []) {
        ctx.bus.on(ev, () => {
          void svc.check([pluginId]);
        });
      }
    }
    // Trophies the history qualifies for: once start has activated every enabled plugin, on return to the app and
    // when any plugin (Gamification included) is turned on or off. The directory calls `checkAll` for the first and last.
    const checkAll = () => {
      void svc.check();
    };
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") checkAll();
    });
    const unsubscribe = ctx.plugins.subscribe(checkAll);
    return () => {
      sub.remove();
      unsubscribe();
    };
  },
};
