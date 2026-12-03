import type { DayKey } from "@/core/days/days";
import type { PluginDefinition } from "@/core/plugins/types";

import { getLifeStatsService } from "./lifestats-service";
import { lifestatsRewards } from "./rewards";
import { LifeStatsMeSection } from "./screens/me-section";

declare module "@/core/events/types" {
  // Emitted (and awaited) from inside Life stats' queue: a handler must never await lifestatsSettled() or queued
  // Life stats work (enqueue and return).
  interface AppEvents {
    /** After a gain commits; `statIds` are the stats that got a new row, `day` the gain's day. */
    "lifestats.changed": { statIds: string[]; day: DayKey };
  }
}

export const lifestatsPlugin: PluginDefinition = {
  id: "lifestats",
  name: "Life stats",
  description: "Stats like Body, Mind and Heart that grow from the things you do.",
  icon: "stats-chart",
  rewards: lifestatsRewards,
  meSection: { order: 20, component: LifeStatsMeSection },
  migrations: [
    {
      id: "lifestats:001",
      up: `CREATE TABLE lifestats_stats (id TEXT PRIMARY KEY, name TEXT NOT NULL, emoji TEXT NOT NULL,
  position INTEGER NOT NULL, removed_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE lifestats_mappings (action_id TEXT NOT NULL, target_id TEXT NOT NULL, stat_id TEXT NOT NULL,
  PRIMARY KEY (action_id, target_id, stat_id));
CREATE TABLE lifestats_seen (action_id TEXT NOT NULL, target_id TEXT NOT NULL, PRIMARY KEY (action_id, target_id));
CREATE TABLE lifestats_gains (key TEXT NOT NULL, stat_id TEXT NOT NULL, day TEXT NOT NULL, points INTEGER NOT NULL,
  created_at INTEGER NOT NULL, PRIMARY KEY (key, stat_id));
CREATE INDEX lifestats_gains_stat_day ON lifestats_gains (stat_id, day);
INSERT INTO lifestats_stats (id, name, emoji, position, removed_at, created_at) VALUES
  ('discipline', 'Discipline', '🎯', 0, NULL, 0),
  ('body', 'Body', '💪', 1, NULL, 0),
  ('mind', 'Mind', '🧠', 2, NULL, 0),
  ('heart', 'Heart', '💛', 3, NULL, 0),
  ('craft', 'Craft', '🛠️', 4, NULL, 0);`,
    },
  ],
  activate(ctx) {
    const svc = getLifeStatsService(ctx);
    // Handlers only queue the work and return (D4): the emitter never waits on a gain or a suggestion.
    for (const source of ctx.plugins.lifeStatsSources()) {
      for (const action of source.lifeStats.actions) {
        ctx.bus.on(action.event, (p) => {
          svc.record(source, action, p);
        });
      }
      for (const ev of source.lifeStats.suggestOn ?? []) {
        ctx.bus.on(ev, () => {
          svc.syncSuggestions();
        });
      }
    }
    // New targets to suggest: now, once start has activated every plugin, and when any plugin is turned on or off.
    svc.syncSuggestions();
    return ctx.plugins.subscribe(() => svc.syncSuggestions());
  },
};
