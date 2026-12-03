import { AppState } from "react-native";

import type { DayKey } from "@/core/days/days";
import { expoNotifier } from "@/core/notifications/notifier";
import type { PluginDefinition } from "@/core/plugins/types";

import { recoveryEntryTypes } from "./entry-types";
import { getRecoveryService } from "./recovery-service";
import { cancelRecoveryReminders, RECOVERY_REMINDER_DEFAULTS, syncRecoveryReminders } from "./reminders";
import { recoveryLifeStats } from "./lifestats";
import { recoveryRewards } from "./rewards";

declare module "@/core/events/types" {
  interface AppEvents {
    "recovery.created": { behaviourId: string };
    /** Once per finished day without a slip, from the day the behaviour was added. Never for an archived day. */
    "recovery.cleanDay": { behaviourId: string; day: DayKey };
    /** A slip was logged, on any day. Consumers must never take XP or stats away. */
    "recovery.slip": { behaviourId: string; day: DayKey };
    /** A slip was removed. If that day was already processed (and not archived), `recovery.cleanDay` follows. */
    "recovery.slipRemoved": { behaviourId: string; day: DayKey };
    /** A milestone was reached (once each; none from before the behaviour was added). */
    "recovery.milestone": { behaviourId: string; days: number };
  }
}

export const recoveryPlugin: PluginDefinition = {
  id: "recovery",
  name: "Recovery",
  description: "Step away from habits that hurt you, at your own pace. A slip never wipes your wins.",
  icon: "leaf",
  tab: { route: "recovery", title: "Recovery", icon: "leaf", order: 30 },
  entryTypes: recoveryEntryTypes,
  rewards: recoveryRewards,
  lifeStats: recoveryLifeStats,
  reminder: {
    title: "Recovery",
    note: "A gentle nudge on days you haven't looked in",
    defaults: RECOVERY_REMINDER_DEFAULTS,
    sync: (ctx) => syncRecoveryReminders(getRecoveryService(ctx), ctx.settings, expoNotifier),
  },
  activate(ctx) {
    const svc = getRecoveryService(ctx);
    ctx.bus.on("journal.entryCreated", (e) => svc.indexLink(e));
    ctx.bus.on("journal.entryDeleted", (e) => svc.dropLink(e.entryId));
    // Clean days and milestones are owed on enable and on every return to the app (design §14).
    const catchUp = () => {
      svc.catchUp().catch((e) => console.warn("[Recovery] couldn't catch up clean days", e));
    };
    catchUp();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") catchUp();
    });
    // Re-planned on every change, which includes opening the tab (`markOpened`).
    const sync = () =>
      syncRecoveryReminders(svc, ctx.settings, expoNotifier).catch((e) =>
        console.warn("[Recovery] couldn't plan reminders", e),
      );
    sync();
    const unsubscribe = svc.subscribe(sync);
    return () => {
      sub.remove();
      unsubscribe();
      cancelRecoveryReminders(expoNotifier).catch((e) => console.warn("[Recovery] couldn't cancel reminders", e));
    };
  },
  migrations: [
    {
      id: "recovery:001",
      up: `CREATE TABLE recovery_behaviours (id TEXT PRIMARY KEY, name TEXT NOT NULL, emoji TEXT NOT NULL,
  started_on TEXT NOT NULL, history_years INTEGER, history_months INTEGER, history_always INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL, created_on TEXT NOT NULL, clean_emitted_through TEXT, archived_at INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE recovery_wins (id TEXT PRIMARY KEY, behaviour_id TEXT NOT NULL, position INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('money', 'time', 'count')), unit TEXT NOT NULL, object TEXT NOT NULL,
  per TEXT NOT NULL CHECK (per IN ('day', 'week')), created_at INTEGER NOT NULL);
CREATE INDEX recovery_wins_behaviour ON recovery_wins (behaviour_id, position);
CREATE TABLE recovery_win_rates (win_id TEXT NOT NULL, effective_from TEXT, amount REAL NOT NULL,
  PRIMARY KEY (win_id, effective_from));
CREATE TABLE recovery_slips (behaviour_id TEXT NOT NULL, day TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (behaviour_id, day));
CREATE TABLE recovery_entry_links (entry_id TEXT PRIMARY KEY, behaviour_id TEXT NOT NULL, day TEXT NOT NULL,
  created_at INTEGER NOT NULL);
CREATE INDEX recovery_entry_links_behaviour ON recovery_entry_links (behaviour_id, day);`,
    },
    {
      // The entry's type, so "From your journal" can name it. Rows indexed before this have none.
      id: "recovery:002",
      up: "ALTER TABLE recovery_entry_links ADD COLUMN type_id TEXT;",
    },
    {
      // Days a behaviour spent archived, so a slip removed inside one never brings back a clean day.
      id: "recovery:003",
      up: `CREATE TABLE recovery_archived_ranges (behaviour_id TEXT NOT NULL, from_day TEXT NOT NULL,
  until_day TEXT NOT NULL, PRIMARY KEY (behaviour_id, from_day));`,
    },
  ],
};
