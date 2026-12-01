import type { DayKey } from "@/core/days/days";
import type { CardTint } from "@/core/entry-types/types";

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type Frequency =
  | { kind: "daily" }
  | { kind: "weekly"; target: number }
  | { kind: "weekdays"; days: Weekday[] };
export type TimeOfDay = "morning" | "afternoon" | "evening" | "any";

export interface Habit {
  id: string;
  name: string;
  emoji: string;
  tint: CardTint;
  frequency: Frequency;
  timeOfDay: TimeOfDay;
  tinyVersion: string | null;
  why: string | null;
  startedOn: DayKey;
  reminderTimes: string[];
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export type HabitInput = Omit<Habit, "id" | "archivedAt" | "createdAt" | "updatedAt">;

export interface Pause {
  id: string;
  habitId: string;
  from: DayKey;
  until: DayKey | null;
}
