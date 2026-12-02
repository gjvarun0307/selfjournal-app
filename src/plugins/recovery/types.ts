import type { DayKey } from "@/core/days/days";

export type WinKind = "money" | "time" | "count";
export type WinPer = "day" | "week";
export type TimeUnit = "hours" | "minutes";

/** One amount in a win's history. It applies from `effectiveFrom` (that day included) until the next rate. */
export interface WinRate {
  /** `null` = from the start date, whatever it is now. */
  effectiveFrom: DayKey | null;
  amount: number;
}

/** Something that adds up for every day without a slip (design §5). Totals are computed on read. */
export interface Win {
  id: string;
  position: number;
  kind: WinKind;
  /** The currency symbol for money, a `TimeUnit` for time, free text for count. */
  unit: string;
  object: string;
  per: WinPer;
  rates: WinRate[];
}

/** "Part of my life for": quiet context, never used in maths or messages. */
export type History = { kind: "length"; years: number; months: number } | { kind: "always" } | null;

export interface Behaviour {
  id: string;
  name: string;
  emoji: string;
  /** "In recovery since". Never moved by a slip. */
  startedOn: DayKey;
  history: History;
  /** The day it was added in the app. Milestones and clean days before it are history. */
  createdOn: DayKey;
  /** The last day catch-up has processed (clean or a slip), or null when none yet. Yesterday after a catch-up. */
  cleanEmittedThrough: DayKey | null;
  archivedAt: number | null;
  position: number;
  wins: Win[];
}

export interface WinInput {
  id?: string;
  kind: WinKind;
  unit: string;
  object: string;
  per: WinPer;
  amount: number;
}

export interface BehaviourInput {
  name: string;
  emoji: string;
  startedOn: DayKey;
  history: History;
  wins: WinInput[];
}
