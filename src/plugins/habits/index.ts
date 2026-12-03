import type { DayKey } from "@/core/days/days";
import { expoNotifier } from "@/core/notifications/notifier";
import type { PluginDefinition } from "@/core/plugins/types";

import { habitsEntryTypes } from "./entry-types";
import { getHabitsService } from "./habits-service";
import { habitsLifeStats } from "./lifestats";
import { habitsRewards } from "./rewards";
import { cancelHabitReminders, syncHabitReminders } from "./reminders";

declare module "@/core/events/types" {
  interface AppEvents {
    "habit.created": { habitId: string };
    /** A check was added, on any day. */
    "habit.completed": { habitId: string; day: DayKey };
    /** A check was removed. Consumers must never take XP or stats away. */
    "habit.uncompleted": { habitId: string; day: DayKey };
    "habit.weeklyGoalReached": { habitId: string; weekStart: DayKey };
  }
}

export const habitsPlugin: PluginDefinition = {
  id: "habits",
  name: "Habits",
  description: "Good habits you want to build. Progress adds up and never resets.",
  icon: "checkmark-circle",
  tab: { route: "habits", title: "Habits", icon: "checkmark-circle", order: 20 },
  entryTypes: habitsEntryTypes,
  rewards: habitsRewards,
  lifeStats: habitsLifeStats,
  activate(ctx) {
    const svc = getHabitsService(ctx);
    ctx.bus.on("journal.entryCreated", (e) => svc.indexLink(e));
    ctx.bus.on("journal.entryDeleted", (e) => svc.dropLink(e.entryId));
    const sync = () =>
      syncHabitReminders(svc, expoNotifier).catch((e) => console.warn("Could not plan habit reminders", e));
    sync();
    const unsubscribe = svc.subscribe(sync);
    return () => {
      unsubscribe();
      cancelHabitReminders(expoNotifier).catch((e) => console.warn("Could not cancel habit reminders", e));
    };
  },
  migrations: [
    {
      id: "habits:001",
      up: `CREATE TABLE habits (id TEXT PRIMARY KEY, name TEXT NOT NULL, emoji TEXT NOT NULL, tint TEXT NOT NULL,
  freq_kind TEXT NOT NULL CHECK (freq_kind IN ('daily', 'weekly', 'weekdays')), weekly_target INTEGER,
  weekdays_mask INTEGER, time_of_day TEXT NOT NULL CHECK (time_of_day IN ('morning', 'afternoon', 'evening', 'any')),
  tiny_version TEXT, why TEXT, started_on TEXT NOT NULL, reminder_times TEXT NOT NULL DEFAULT '[]',
  position INTEGER NOT NULL, archived_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE habit_checks (habit_id TEXT NOT NULL, day TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (habit_id, day));
CREATE INDEX habit_checks_day ON habit_checks (day);
CREATE TABLE habit_pauses (id TEXT PRIMARY KEY, habit_id TEXT NOT NULL, from_day TEXT NOT NULL, until_day TEXT);
CREATE INDEX habit_pauses_habit ON habit_pauses (habit_id, from_day);
CREATE TABLE habit_weeks_reached (habit_id TEXT NOT NULL, week_start TEXT NOT NULL, target INTEGER NOT NULL,
  PRIMARY KEY (habit_id, week_start));
CREATE TABLE habit_entry_links (entry_id TEXT PRIMARY KEY, habit_id TEXT NOT NULL, day TEXT NOT NULL,
  created_at INTEGER NOT NULL);
CREATE INDEX habit_entry_links_habit ON habit_entry_links (habit_id, day);`,
    },
  ],
};
