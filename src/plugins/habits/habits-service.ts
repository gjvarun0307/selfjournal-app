import * as Crypto from "expo-crypto";

import { daysBetween, dayKey, shiftDay, weekStart, type DayKey } from "@/core/days/days";
import type { Db } from "@/core/db/types";
import type { EntryLink } from "@/core/entry-links";
import type { CardTint } from "@/core/entry-types/types";
import type { PluginContext } from "@/core/plugins/types";

import { lastEmoji } from "@/core/emoji";
import { mergePauses } from "./schedule";
import type { Frequency, Habit, HabitInput, Pause, TimeOfDay, Weekday } from "./types";

/** Input that breaks a habit rule, an unknown id, or a check on a future day. */
export class HabitInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HabitInvalidError";
  }
}

export interface CheckResult {
  added: boolean;
  totalDays: number;
  /** This check recorded the week as reached. */
  weekReached: boolean;
  /** The latest check before the checked day. */
  previousCheckDay: DayKey | null;
  /** Paused days strictly between `previousCheckDay` and the checked day; 0 without a previous check. */
  pausedDaysBetween: number;
}

export interface LinkedEntry {
  day: DayKey;
  entryId: string;
  createdAt: number;
}

export interface HabitsService {
  list(opts?: { includeArchived?: boolean }): Promise<Habit[]>;
  get(id: string): Promise<Habit | null>;
  create(input: HabitInput): Promise<Habit>;
  update(id: string, input: HabitInput): Promise<Habit>;
  setArchived(id: string, archived: boolean): Promise<void>;
  remove(id: string): Promise<void>;
  check(id: string, day: DayKey): Promise<CheckResult>;
  uncheck(id: string, day: DayKey): Promise<void>;
  checkDays(id: string, from: DayKey, to: DayKey): Promise<DayKey[]>;
  doneOn(day: DayKey): Promise<Set<string>>;
  weekCount(id: string, day: DayKey): Promise<number>;
  totalDays(id: string): Promise<number>;
  weeksReached(id: string): Promise<number>;
  pauses(id: string): Promise<Pause[]>;
  addPause(id: string, from: DayKey, until: DayKey | null): Promise<void>;
  removePause(pauseId: string): Promise<void>;
  linkedEntries(id: string, from: DayKey, to: DayKey): Promise<LinkedEntry[]>;
  /** Stores the first link to an existing habit. Never adds a check. */
  indexLink(e: { entryId: string; day: DayKey; links: EntryLink[] }): Promise<void>;
  dropLink(entryId: string): Promise<void>;
  subscribe(listener: () => void): () => void;
}

interface HabitRow {
  id: string;
  name: string;
  emoji: string;
  tint: string;
  freq_kind: string;
  weekly_target: number | null;
  weekdays_mask: number | null;
  time_of_day: string;
  tiny_version: string | null;
  why: string | null;
  started_on: string;
  reminder_times: string;
  archived_at: number | null;
  created_at: number;
  updated_at: number;
}

const TINTS: readonly CardTint[] = ["sky", "sage", "peach", "lilac", "sand", "mint"];
const TIMES: readonly TimeOfDay[] = ["morning", "afternoon", "evening", "any"];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_NAME = 40;

function invalid(message: string): never {
  throw new HabitInvalidError(message);
}

function optionalText(v: string | null): string | null {
  const t = v?.trim() ?? "";
  return t === "" ? null : t;
}

function checkDay(day: DayKey, what: string) {
  if (!DAY_RE.test(day)) invalid(`${what} is not a day.`);
}

function normalizeFrequency(f: Frequency): Frequency {
  if (f.kind === "daily") return { kind: "daily" };
  if (f.kind === "weekly") {
    if (!Number.isInteger(f.target) || f.target < 1 || f.target > 6) invalid("Weekly target must be 1 to 6.");
    return { kind: "weekly", target: f.target };
  }
  if (f.kind === "weekdays") {
    const days = [...new Set(f.days)].sort((a, b) => a - b);
    if (days.length === 0) invalid("Pick at least one weekday.");
    if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) invalid("Weekdays are 1 to 7.");
    return { kind: "weekdays", days };
  }
  return invalid("Unknown frequency.");
}

function normalize(input: HabitInput, today: DayKey): HabitInput {
  const name = input.name.trim();
  if (name.length === 0 || [...name].length > MAX_NAME) invalid(`Name must be 1 to ${MAX_NAME} characters.`);
  if (lastEmoji(input.emoji) !== input.emoji) invalid("Emoji must be a single emoji.");
  if (!TINTS.includes(input.tint)) invalid("Unknown colour.");
  if (!TIMES.includes(input.timeOfDay)) invalid("Unknown time of day.");
  if (!input.reminderTimes.every((t) => TIME_RE.test(t))) invalid("Reminder times must be HH:MM.");
  checkDay(input.startedOn, "Started");
  if (input.startedOn > today) invalid("Started can't be in the future.");
  return {
    name,
    emoji: input.emoji,
    tint: input.tint,
    frequency: normalizeFrequency(input.frequency),
    timeOfDay: input.timeOfDay,
    tinyVersion: optionalText(input.tinyVersion),
    why: optionalText(input.why),
    startedOn: input.startedOn,
    reminderTimes: [...new Set(input.reminderTimes)].sort(),
  };
}

function maskOf(days: Weekday[]): number {
  return days.reduce((m, d) => m | (1 << (d - 1)), 0);
}

function daysOf(mask: number): Weekday[] {
  const out: Weekday[] = [];
  for (let d = 1; d <= 7; d++) if (mask & (1 << (d - 1))) out.push(d as Weekday);
  return out;
}

function frequencyColumns(f: Frequency): [string, number | null, number | null] {
  if (f.kind === "weekly") return ["weekly", f.target, null];
  if (f.kind === "weekdays") return ["weekdays", null, maskOf(f.days)];
  return ["daily", null, null];
}

function toHabit(r: HabitRow): Habit {
  const frequency: Frequency =
    r.freq_kind === "weekly"
      ? { kind: "weekly", target: r.weekly_target ?? 1 }
      : r.freq_kind === "weekdays"
        ? { kind: "weekdays", days: daysOf(r.weekdays_mask ?? 0) }
        : { kind: "daily" };
  return {
    id: r.id,
    name: r.name,
    emoji: r.emoji,
    tint: r.tint as CardTint,
    frequency,
    timeOfDay: r.time_of_day as TimeOfDay,
    tinyVersion: r.tiny_version,
    why: r.why,
    startedOn: r.started_on,
    reminderTimes: JSON.parse(r.reminder_times) as string[],
    archivedAt: r.archived_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** Paused days in the open range (after, before), counted against merged pauses. */
function pausedStrictlyBetween(pauses: Pause[], after: DayKey, before: DayKey): number {
  const lo = shiftDay(after, 1);
  const hi = shiftDay(before, -1);
  if (lo > hi) return 0;
  let n = 0;
  for (const p of mergePauses(pauses)) {
    const from = p.from > lo ? p.from : lo;
    const until = p.until === null || p.until > hi ? hi : p.until;
    if (from <= until) n += daysBetween(from, until) + 1;
  }
  return n;
}

async function countIn(db: Db, habitId: string, from: DayKey, to: DayKey): Promise<number> {
  const r = await db.first<{ n: number }>(
    "SELECT COUNT(*) AS n FROM habit_checks WHERE habit_id = ? AND day BETWEEN ? AND ?",
    [habitId, from, to],
  );
  return r?.n ?? 0;
}

/** Kept per context so writes made by the shared service (e.g. from `activate`) reach every subscriber. */
const listenerSets = new WeakMap<PluginContext, Set<() => void>>();

function listenersOf(ctx: PluginContext): Set<() => void> {
  let set = listenerSets.get(ctx);
  if (!set) listenerSets.set(ctx, (set = new Set()));
  return set;
}

export function createHabitsService(
  ctx: PluginContext,
  opts: { now?(): number; randomId?(): string; today?(): DayKey } = {},
): HabitsService {
  const now = opts.now ?? Date.now;
  const randomId = opts.randomId ?? (() => Crypto.randomUUID());
  const today = opts.today ?? (() => dayKey(new Date(now())));
  const listeners = listenersOf(ctx);
  const notify = () => {
    for (const l of [...listeners]) l();
  };
  const db = ctx.db;

  async function get(id: string): Promise<Habit | null> {
    const row = await db.first<HabitRow>("SELECT * FROM habits WHERE id = ?", [id]);
    return row ? toHabit(row) : null;
  }

  async function mustGet(id: string): Promise<Habit> {
    return (await get(id)) ?? invalid(`Habit "${id}" not found.`);
  }

  async function pauses(id: string): Promise<Pause[]> {
    const rows = await db.all<{ id: string; habit_id: string; from_day: string; until_day: string | null }>(
      "SELECT id, habit_id, from_day, until_day FROM habit_pauses WHERE habit_id = ? ORDER BY from_day",
      [id],
    );
    return rows.map((r) => ({ id: r.id, habitId: r.habit_id, from: r.from_day, until: r.until_day }));
  }

  async function totalDays(id: string): Promise<number> {
    const r = await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM habit_checks WHERE habit_id = ?", [id]);
    return r?.n ?? 0;
  }

  return {
    async list(o = {}) {
      const rows = await db.all<HabitRow>(
        `SELECT * FROM habits ${o.includeArchived ? "" : "WHERE archived_at IS NULL"} ORDER BY position, created_at, rowid`,
      );
      return rows.map(toHabit);
    },
    get,
    async create(raw) {
      const h = normalize(raw, today());
      const id = randomId();
      const ts = now();
      const [kind, target, mask] = frequencyColumns(h.frequency);
      await db.run(
        `INSERT INTO habits (id, name, emoji, tint, freq_kind, weekly_target, weekdays_mask, time_of_day, tiny_version,
           why, started_on, reminder_times, position, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM habits), NULL, ?, ?)`,
        [
          id, h.name, h.emoji, h.tint, kind, target, mask, h.timeOfDay, h.tinyVersion,
          h.why, h.startedOn, JSON.stringify(h.reminderTimes), ts, ts,
        ],
      );
      notify();
      await ctx.bus.emit("habit.created", { habitId: id });
      return { id, ...h, archivedAt: null, createdAt: ts, updatedAt: ts };
    },
    async update(id, raw) {
      const old = await mustGet(id);
      const h = normalize(raw, today());
      const ts = now();
      const [kind, target, mask] = frequencyColumns(h.frequency);
      await db.transaction(async (tx) => {
        const earliest = await tx.first<{ d: string | null }>(
          "SELECT MIN(day) AS d FROM habit_checks WHERE habit_id = ?",
          [id],
        );
        if (earliest?.d && h.startedOn > earliest.d) invalid("Started can't be later than the first day done.");
        await tx.run(
          `UPDATE habits SET name = ?, emoji = ?, tint = ?, freq_kind = ?, weekly_target = ?, weekdays_mask = ?,
             time_of_day = ?, tiny_version = ?, why = ?, started_on = ?, reminder_times = ?, updated_at = ? WHERE id = ?`,
          [
            h.name, h.emoji, h.tint, kind, target, mask, h.timeOfDay, h.tinyVersion,
            h.why, h.startedOn, JSON.stringify(h.reminderTimes), ts, id,
          ],
        );
      });
      notify();
      if (h.name !== old.name || h.emoji !== old.emoji) {
        await ctx.bus.emit("entryLink.labelChanged", { pluginId: "habits", refId: id, label: h.name, emoji: h.emoji });
      }
      return { ...old, ...h, updatedAt: ts };
    },
    async setArchived(id, archived) {
      await mustGet(id);
      const ts = now();
      await db.run("UPDATE habits SET archived_at = ?, updated_at = ? WHERE id = ?", [archived ? ts : null, ts, id]);
      notify();
    },
    async remove(id) {
      await db.transaction(async (tx) => {
        for (const table of ["habit_checks", "habit_pauses", "habit_weeks_reached", "habit_entry_links"]) {
          await tx.run(`DELETE FROM ${table} WHERE habit_id = ?`, [id]);
        }
        await tx.run("DELETE FROM habits WHERE id = ?", [id]);
      });
      // The habit is gone now, so screens and reminders must reload whatever happens next.
      try {
        // The tick moment's anniversary bookkeeping (see the Habits tab) goes with the habit. A key left behind
        // is harmless, so a failure here doesn't fail the delete.
        await ctx.settings.delete(`anniv.${id}`);
      } catch (e) {
        console.warn("[Habits] couldn't forget a deleted habit's anniversaries", e);
      } finally {
        notify();
      }
    },
    async check(id, day) {
      checkDay(day, "Day");
      if (day > today()) invalid("Future days can't be marked done.");
      const ws = weekStart(day);
      let added = false;
      let weekReached = false;
      let total = 0;
      let previous: DayKey | null = null;
      await db.transaction(async (tx) => {
        const row = await tx.first<HabitRow>("SELECT * FROM habits WHERE id = ?", [id]);
        if (!row) invalid(`Habit "${id}" not found.`);
        const habit = toHabit(row);
        const { changes } = await tx.run(
          "INSERT OR IGNORE INTO habit_checks (habit_id, day, created_at) VALUES (?, ?, ?)",
          [id, day, now()],
        );
        added = changes > 0;
        if (added) {
          if (day < habit.startedOn) await tx.run("UPDATE habits SET started_on = ? WHERE id = ?", [day, id]);
          const f = habit.frequency;
          if (f.kind === "weekly" && (await countIn(tx, id, ws, shiftDay(ws, 6))) >= f.target) {
            const r = await tx.run(
              "INSERT OR IGNORE INTO habit_weeks_reached (habit_id, week_start, target) VALUES (?, ?, ?)",
              [id, ws, f.target],
            );
            weekReached = r.changes > 0;
          }
        }
        const t = await tx.first<{ n: number }>("SELECT COUNT(*) AS n FROM habit_checks WHERE habit_id = ?", [id]);
        total = t?.n ?? 0;
        const p = await tx.first<{ d: string | null }>(
          "SELECT MAX(day) AS d FROM habit_checks WHERE habit_id = ? AND day < ?",
          [id, day],
        );
        previous = p?.d ?? null;
      });
      const result: CheckResult = {
        added,
        totalDays: total,
        weekReached,
        previousCheckDay: previous,
        pausedDaysBetween: previous === null ? 0 : pausedStrictlyBetween(await pauses(id), previous, day),
      };
      if (!added) return result;
      notify();
      await ctx.bus.emit("habit.completed", { habitId: id, day });
      if (weekReached) await ctx.bus.emit("habit.weeklyGoalReached", { habitId: id, weekStart: ws });
      return result;
    },
    async uncheck(id, day) {
      const ws = weekStart(day);
      let removed = false;
      await db.transaction(async (tx) => {
        const { changes } = await tx.run("DELETE FROM habit_checks WHERE habit_id = ? AND day = ?", [id, day]);
        removed = changes > 0;
        if (!removed) return;
        const reached = await tx.first<{ target: number }>(
          "SELECT target FROM habit_weeks_reached WHERE habit_id = ? AND week_start = ?",
          [id, ws],
        );
        if (reached && (await countIn(tx, id, ws, shiftDay(ws, 6))) < reached.target) {
          await tx.run("DELETE FROM habit_weeks_reached WHERE habit_id = ? AND week_start = ?", [id, ws]);
        }
      });
      if (!removed) return;
      notify();
      await ctx.bus.emit("habit.uncompleted", { habitId: id, day });
    },
    async checkDays(id, from, to) {
      const rows = await db.all<{ day: string }>(
        "SELECT day FROM habit_checks WHERE habit_id = ? AND day BETWEEN ? AND ? ORDER BY day",
        [id, from, to],
      );
      return rows.map((r) => r.day);
    },
    async doneOn(day) {
      const rows = await db.all<{ habit_id: string }>("SELECT habit_id FROM habit_checks WHERE day = ?", [day]);
      return new Set(rows.map((r) => r.habit_id));
    },
    async weekCount(id, day) {
      const ws = weekStart(day);
      return countIn(db, id, ws, shiftDay(ws, 6));
    },
    totalDays,
    async weeksReached(id) {
      const r = await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM habit_weeks_reached WHERE habit_id = ?", [id]);
      return r?.n ?? 0;
    },
    pauses,
    async addPause(id, from, until) {
      checkDay(from, "From");
      if (until !== null) {
        checkDay(until, "Until");
        if (until < from) invalid("A pause can't end before it starts.");
      }
      await mustGet(id);
      await db.transaction(async (tx) => {
        const rows = await tx.all<{ id: string; from_day: string; until_day: string | null }>(
          "SELECT id, from_day, until_day FROM habit_pauses WHERE habit_id = ?",
          [id],
        );
        const merged = mergePauses([
          ...rows.map((r) => ({ id: r.id, habitId: id, from: r.from_day, until: r.until_day })),
          { id: randomId(), habitId: id, from, until },
        ]);
        await tx.run("DELETE FROM habit_pauses WHERE habit_id = ?", [id]);
        for (const p of merged) {
          await tx.run("INSERT INTO habit_pauses (id, habit_id, from_day, until_day) VALUES (?, ?, ?, ?)", [
            p.id,
            id,
            p.from,
            p.until,
          ]);
        }
      });
      notify();
    },
    async removePause(pauseId) {
      const { changes } = await db.run("DELETE FROM habit_pauses WHERE id = ?", [pauseId]);
      if (changes > 0) notify();
    },
    async linkedEntries(id, from, to) {
      const rows = await db.all<{ day: string; entry_id: string; created_at: number }>(
        `SELECT day, entry_id, created_at FROM habit_entry_links
         WHERE habit_id = ? AND day BETWEEN ? AND ? ORDER BY day, created_at`,
        [id, from, to],
      );
      return rows.map((r) => ({ day: r.day, entryId: r.entry_id, createdAt: r.created_at }));
    },
    async indexLink(e) {
      for (const l of e.links) {
        if (l.pluginId !== "habits") continue;
        if (!(await db.first("SELECT 1 FROM habits WHERE id = ?", [l.refId]))) continue;
        const { changes } = await db.run(
          "INSERT OR IGNORE INTO habit_entry_links (entry_id, habit_id, day, created_at) VALUES (?, ?, ?, ?)",
          [e.entryId, l.refId, e.day, now()],
        );
        if (changes > 0) notify();
        return;
      }
    },
    async dropLink(entryId) {
      const { changes } = await db.run("DELETE FROM habit_entry_links WHERE entry_id = ?", [entryId]);
      if (changes > 0) notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const services = new WeakMap<PluginContext, HabitsService>();

/** One service per context, so every screen and `activate` share the same subscribers. */
export function getHabitsService(ctx: PluginContext): HabitsService {
  let s = services.get(ctx);
  if (!s) services.set(ctx, (s = createHabitsService(ctx)));
  return s;
}
