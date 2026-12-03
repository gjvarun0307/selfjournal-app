import * as Crypto from "expo-crypto";

import { dayKey, shiftDay, type DayKey } from "@/core/days/days";
import type { Db } from "@/core/db/types";
import type { LifeStatsSource, StatAction, StatTarget } from "@/core/lifestats/types";
import type { PluginContext } from "@/core/plugins/types";

import { MAX_STATS, MAX_STATS_PER_TARGET, MIN_STATS, WINDOW_DAYS } from "./numbers";
import { rankOf, statPoints } from "./points";

export interface Stat {
  id: string;
  name: string;
  emoji: string;
  position: number;
  /** Hidden from the chart and gets no new gains; its points and mappings are kept. */
  removed: boolean;
}

export interface StatLevel extends Stat {
  points: number;
  rank: 1 | 2 | 3 | 4 | 5;
  /** Share of the way to the next rank (rank 5: 1). */
  progress: number;
}

export interface StatMapping {
  actionId: string;
  targetId: string;
  /** Every mapped stat, removed ones included (a removed stat keeps its mappings). */
  statIds: string[];
}

/** Thrown when a change would leave fewer than MIN_STATS or more than MAX_STATS shown. */
export class StatCountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StatCountError";
  }
}

export interface LifeStatsService {
  /** All stats, removed ones included, by position. */
  stats(): Promise<Stat[]>;
  /** Shown stats only, by position, with points decayed to `today`. */
  levels(today?: DayKey): Promise<StatLevel[]>;
  /** Name trimmed, 1 to 20 characters. Keeps the id. */
  rename(id: string, name: string, emoji: string): Promise<void>;
  /** A new stat, last. Returns its id (`stat-<uuid>`). */
  add(name: string, emoji: string): Promise<string>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  mappings(): Promise<StatMapping[]>;
  /** Replaces the target's stats (at most MAX_STATS_PER_TARGET) and marks the target seen. */
  setMapping(actionId: string, targetId: string, statIds: string[]): Promise<void>;
  /** Queued. One gain per mapped, shown stat at the time it runs; at most once per action key and stat. */
  record(source: LifeStatsSource, action: StatAction, payload: unknown): void;
  /** Queued. Maps each unseen target of the enabled sources to its hint's stat (if shown), and marks it seen. */
  syncSuggestions(): void;
  /** Called after any write that changes stats, mappings or gains. */
  subscribe(listener: () => void): () => void;
}

interface StatRow {
  id: string;
  name: string;
  emoji: string;
  position: number;
  removed_at: number | null;
}

const NAME_MAX = 20;

// One queue for every Life stats write (D4): gains, suggestions and the user's edits never interleave.
let tail: Promise<void> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task);
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Resolves once every queued Life stats write has finished. */
export async function lifestatsSettled(): Promise<void> {
  let seen: Promise<void>;
  do {
    seen = tail;
    await seen;
  } while (seen !== tail);
}

/** Kept per context, so the service `activate` uses and the one screens use share listeners. */
const listenersOf = new WeakMap<PluginContext, Set<() => void>>();

function listeners(ctx: PluginContext): Set<() => void> {
  let s = listenersOf.get(ctx);
  if (!s) listenersOf.set(ctx, (s = new Set()));
  return s;
}

function toStat(r: StatRow): Stat {
  return { id: r.id, name: r.name, emoji: r.emoji, position: r.position, removed: r.removed_at !== null };
}

function cleanName(name: string): string {
  const trimmed = name.trim();
  const length = [...trimmed].length;
  if (length < 1 || length > NAME_MAX) throw new Error(`A stat name needs 1 to ${NAME_MAX} characters`);
  return trimmed;
}

function cleanEmoji(emoji: string): string {
  const trimmed = emoji.trim();
  if (!trimmed) throw new Error("A stat needs an emoji");
  return trimmed;
}

async function shownCount(q: Db): Promise<number> {
  const row = await q.first<{ n: number }>("SELECT COUNT(*) AS n FROM lifestats_stats WHERE removed_at IS NULL");
  return row?.n ?? 0;
}

export function createLifeStatsService(
  ctx: PluginContext,
  deps: { now?: () => number; today?: () => DayKey } = {},
): LifeStatsService {
  const now = deps.now ?? Date.now;
  const today = deps.today ?? (() => dayKey(new Date(now())));
  const db = ctx.db;
  const subs = listeners(ctx);
  const notify = () => {
    for (const l of [...subs]) l();
  };

  /** A user's edit: queued, notifies after it commits, and rejects to the caller on error. */
  function write<T>(task: () => Promise<T>): Promise<T> {
    return enqueue(async () => {
      const result = await task();
      notify();
      return result;
    });
  }

  async function statRows(): Promise<StatRow[]> {
    return db.all<StatRow>(
      "SELECT id, name, emoji, position, removed_at FROM lifestats_stats ORDER BY position, created_at",
    );
  }

  async function runRecord(action: StatAction, payload: unknown): Promise<void> {
    const p = payload as never;
    const target = action.target(p);
    const key = `${action.id}:${action.key(p)}`;
    const day = action.day(p);
    const statIds: string[] = [];
    await db.transaction(async (tx) => {
      // The stats mapped now: a later remap never moves this gain (D3).
      const stats = await tx.all<{ id: string }>(
        `SELECT s.id FROM lifestats_mappings m JOIN lifestats_stats s ON s.id = m.stat_id
         WHERE m.action_id = ? AND m.target_id = ? AND s.removed_at IS NULL ORDER BY s.position`,
        [action.id, target],
      );
      for (const s of stats) {
        const res = await tx.run(
          "INSERT OR IGNORE INTO lifestats_gains (key, stat_id, day, points, created_at) VALUES (?, ?, ?, ?, ?)",
          [key, s.id, day, action.points, now()],
        );
        if (res.changes > 0) statIds.push(s.id);
      }
    });
    if (statIds.length === 0) return;
    notify();
    // After the commit, from inside the queue (D4): a handler must never await Life stats' queued work.
    await ctx.bus.emit("lifestats.changed", { statIds, day });
  }

  /** Which stats count changed (a stat removed, restored or added), so "Well rounded" is rechecked. After the commit, inside the queue. */
  async function changedStat(id: string): Promise<void> {
    notify();
    await ctx.bus.emit("lifestats.changed", { statIds: [id], day: today() });
  }

  async function runSync(): Promise<void> {
    const targets: StatTarget[] = [];
    for (const source of ctx.plugins.lifeStatsSources()) {
      if (!source.enabled) continue;
      try {
        targets.push(...(await source.targets()));
      } catch (e) {
        console.warn(`[Life stats] couldn't read targets of ${source.pluginId}`, e);
      }
    }
    if (targets.length === 0) return;
    let mapped = false;
    await db.transaction(async (tx) => {
      const shown = new Set(
        (await tx.all<{ id: string }>("SELECT id FROM lifestats_stats WHERE removed_at IS NULL")).map((r) => r.id),
      );
      for (const t of targets) {
        // Seen once, never suggested again: a mapping the user cleared stays cleared (D5).
        const res = await tx.run("INSERT OR IGNORE INTO lifestats_seen (action_id, target_id) VALUES (?, ?)", [
          t.actionId,
          t.id,
        ]);
        if (res.changes === 0 || !t.hint || !shown.has(t.hint)) continue;
        await tx.run("INSERT OR IGNORE INTO lifestats_mappings (action_id, target_id, stat_id) VALUES (?, ?, ?)", [
          t.actionId,
          t.id,
          t.hint,
        ]);
        mapped = true;
      }
    });
    if (mapped) notify();
  }

  // A sync queued and not started yet already sees every target added before it, so later requests share it.
  let pendingSync: Promise<void> | null = null;

  return {
    async stats() {
      return (await statRows()).map(toStat);
    },

    async levels(day = today()) {
      const shown = (await statRows()).filter((r) => r.removed_at === null);
      const since = shiftDay(day, -WINDOW_DAYS);
      const out: StatLevel[] = [];
      for (const r of shown) {
        const gains = await db.all<{ day: DayKey; points: number }>(
          "SELECT day, points FROM lifestats_gains WHERE stat_id = ? AND day >= ?",
          [r.id, since],
        );
        const points = statPoints(gains, day);
        out.push({ ...toStat(r), points, ...rankOf(points) });
      }
      return out;
    },

    rename(id, name, emoji) {
      return write(async () => {
        const clean = cleanName(name);
        const res = await db.run("UPDATE lifestats_stats SET name = ?, emoji = ? WHERE id = ?", [
          clean,
          cleanEmoji(emoji),
          id,
        ]);
        if (res.changes === 0) throw new Error(`Unknown stat: ${id}`);
      });
    },

    add(name, emoji) {
      return write(async () => {
        const clean = cleanName(name);
        const cleanE = cleanEmoji(emoji);
        const id = `stat-${Crypto.randomUUID()}`;
        await db.transaction(async (tx) => {
          if ((await shownCount(tx)) + 1 > MAX_STATS) throw new StatCountError(`At most ${MAX_STATS} stats`);
          const last = await tx.first<{ p: number | null }>("SELECT MAX(position) AS p FROM lifestats_stats");
          await tx.run(
            "INSERT INTO lifestats_stats (id, name, emoji, position, removed_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
            [id, clean, cleanE, (last?.p ?? -1) + 1, now()],
          );
        });
        await changedStat(id);
        return id;
      });
    },

    remove(id) {
      return write(async () => {
        let done = false;
        await db.transaction(async (tx) => {
          const row = await tx.first<{ removed_at: number | null }>(
            "SELECT removed_at FROM lifestats_stats WHERE id = ?",
            [id],
          );
          if (!row) throw new Error(`Unknown stat: ${id}`);
          if (row.removed_at !== null) return;
          if ((await shownCount(tx)) - 1 < MIN_STATS) throw new StatCountError(`At least ${MIN_STATS} stats`);
          await tx.run("UPDATE lifestats_stats SET removed_at = ? WHERE id = ?", [now(), id]);
          done = true;
        });
        if (done) await changedStat(id);
      });
    },

    restore(id) {
      return write(async () => {
        let done = false;
        await db.transaction(async (tx) => {
          const row = await tx.first<{ removed_at: number | null }>(
            "SELECT removed_at FROM lifestats_stats WHERE id = ?",
            [id],
          );
          if (!row) throw new Error(`Unknown stat: ${id}`);
          if (row.removed_at === null) return;
          if ((await shownCount(tx)) + 1 > MAX_STATS) throw new StatCountError(`At most ${MAX_STATS} stats`);
          await tx.run("UPDATE lifestats_stats SET removed_at = NULL WHERE id = ?", [id]);
          done = true;
        });
        if (done) await changedStat(id);
      });
    },

    async mappings() {
      const rows = await db.all<{ action_id: string; target_id: string; stat_id: string }>(
        `SELECT m.action_id, m.target_id, m.stat_id FROM lifestats_mappings m
         JOIN lifestats_stats s ON s.id = m.stat_id ORDER BY m.action_id, m.target_id, s.position`,
      );
      const out: StatMapping[] = [];
      for (const r of rows) {
        const last = out[out.length - 1];
        if (last && last.actionId === r.action_id && last.targetId === r.target_id) last.statIds.push(r.stat_id);
        else out.push({ actionId: r.action_id, targetId: r.target_id, statIds: [r.stat_id] });
      }
      return out;
    },

    setMapping(actionId, targetId, statIds) {
      return write(async () => {
        const ids = [...new Set(statIds)];
        if (ids.length > MAX_STATS_PER_TARGET) throw new Error(`At most ${MAX_STATS_PER_TARGET} stats per item`);
        await db.transaction(async (tx) => {
          for (const id of ids) {
            if (!(await tx.first("SELECT 1 FROM lifestats_stats WHERE id = ?", [id]))) {
              throw new Error(`Unknown stat: ${id}`);
            }
          }
          await tx.run("DELETE FROM lifestats_mappings WHERE action_id = ? AND target_id = ?", [actionId, targetId]);
          for (const id of ids) {
            await tx.run("INSERT INTO lifestats_mappings (action_id, target_id, stat_id) VALUES (?, ?, ?)", [
              actionId,
              targetId,
              id,
            ]);
          }
          await tx.run("INSERT OR IGNORE INTO lifestats_seen (action_id, target_id) VALUES (?, ?)", [
            actionId,
            targetId,
          ]);
        });
      });
    },

    record(source, action, payload) {
      void enqueue(async () => {
        try {
          await runRecord(action, payload);
        } catch (e) {
          console.warn(`[Life stats] couldn't record ${action.id} from ${source.pluginId}`, e);
        }
      });
    },

    syncSuggestions() {
      if (pendingSync) return;
      pendingSync = enqueue(async () => {
        pendingSync = null;
        try {
          await runSync();
        } catch (e) {
          console.warn("[Life stats] couldn't sync suggestions", e);
        }
      });
    },

    subscribe(listener) {
      subs.add(listener);
      return () => {
        subs.delete(listener);
      };
    },
  };
}

const services = new WeakMap<PluginContext, LifeStatsService>();

/** One service per context. */
export function getLifeStatsService(ctx: PluginContext): LifeStatsService {
  let svc = services.get(ctx);
  if (!svc) services.set(ctx, (svc = createLifeStatsService(ctx)));
  return svc;
}
