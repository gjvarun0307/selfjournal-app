import * as Crypto from "expo-crypto";

import { dayKey, shiftDay, type DayKey } from "@/core/days/days";
import type { Db } from "@/core/db/types";
import { lastEmoji } from "@/core/emoji";
import type { EntryLink } from "@/core/entry-links";
import type { PluginContext } from "@/core/plugins/types";

import { reachedMilestones } from "./milestones";
import type { Behaviour, BehaviourInput, History, Win, WinInput, WinKind, WinPer } from "./types";
import { cleanDaysToEmit, winTotal } from "./wins";

/** Input that breaks a Recovery rule, an unknown id, or a slip on a day that can't have one. */
export class RecoveryInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecoveryInvalidError";
  }
}

export interface LinkedEntry {
  entryId: string;
  /** The journal entry's type, or null for an entry indexed before types were kept. */
  typeId: string | null;
  day: DayKey;
  createdAt: number;
}

export interface WinTotal {
  winId: string;
  total: number;
}

export interface RecoveryService {
  list(opts?: { includeArchived?: boolean }): Promise<Behaviour[]>;
  get(id: string): Promise<Behaviour | null>;
  create(input: BehaviourInput): Promise<Behaviour>;
  update(id: string, input: BehaviourInput): Promise<Behaviour>;
  /**
   * Archiving catches up first, so the days owed until now are still emitted. Unarchiving skips the archived
   * days (kept as a window, so removing a slip inside it never emits them): clean-day events resume from today.
   */
  setArchived(id: string, archived: boolean): Promise<void>;
  /** Deletes the behaviour and everything Recovery keeps about it. Journal entries stay. */
  remove(id: string): Promise<void>;
  logSlip(id: string, day: DayKey): Promise<{ added: boolean }>;
  removeSlip(id: string, day: DayKey): Promise<void>;
  /** Newest first. */
  slips(id: string): Promise<DayKey[]>;
  totals(b: Behaviour): Promise<WinTotal[]>;
  /** Emits the clean days and milestones still owed for every active behaviour (design §14). */
  catchUp(): Promise<void>;
  markOpened(day: DayKey): Promise<void>;
  lastOpened(): Promise<DayKey | null>;
  shownMilestones(id: string): Promise<Set<string>>;
  markMilestoneShown(id: string, key: string): Promise<void>;
  /** Newest first. */
  linkedEntries(id: string): Promise<LinkedEntry[]>;
  /** Stores the first link to an existing behaviour, with the entry's type when given. */
  indexLink(e: { entryId: string; typeId?: string; day: DayKey; links: EntryLink[] }): Promise<void>;
  dropLink(entryId: string): Promise<void>;
  subscribe(listener: () => void): () => void;
}

interface BehaviourRow {
  id: string;
  name: string;
  emoji: string;
  started_on: string;
  history_years: number | null;
  history_months: number | null;
  history_always: number;
  position: number;
  created_on: string;
  clean_emitted_through: string | null;
  archived_at: number | null;
}

interface WinRow {
  id: string;
  behaviour_id: string;
  position: number;
  kind: string;
  unit: string;
  object: string;
  per: string;
}

interface RateRow {
  win_id: string;
  effective_from: string | null;
  amount: number;
}

const KINDS: readonly WinKind[] = ["money", "time", "count"];
const PERS: readonly WinPer[] = ["day", "week"];
const TIME_UNITS = ["hours", "minutes"];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NAME = 40;
const MAX_WINS = 3;
/** Clean days emitted per marker write during a catch-up. */
const CATCH_UP_BATCH = 50;

const OPENED_DAY = "opened.day";
const emittedKey = (id: string) => `ms.emitted.${id}`;
const shownKey = (id: string) => `ms.shown.${id}`;

function invalid(message: string): never {
  throw new RecoveryInvalidError(message);
}

function checkDay(day: DayKey, what: string) {
  if (!DAY_RE.test(day)) invalid(`${what} is not a day.`);
}

function normalizeHistory(h: History): History {
  if (h === null) return null;
  if (h.kind === "always") return { kind: "always" };
  if (h.kind === "length") {
    const ok = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
    if (!ok(h.years, 150) || !ok(h.months, 11)) invalid("Years and months must be whole numbers (months 0 to 11).");
    return { kind: "length", years: h.years, months: h.months };
  }
  return invalid("Unknown history.");
}

function normalizeWin(w: WinInput): WinInput {
  if (!KINDS.includes(w.kind)) invalid("Unknown win kind.");
  if (!PERS.includes(w.per)) invalid("A win is per day or per week.");
  if (!Number.isFinite(w.amount) || w.amount <= 0) invalid("A win's amount must be more than 0.");
  const unit = w.unit.trim();
  if (w.kind === "time" && !TIME_UNITS.includes(unit)) invalid("Time is in hours or minutes.");
  return { ...(w.id ? { id: w.id } : {}), kind: w.kind, unit, object: w.object.trim(), per: w.per, amount: w.amount };
}

function normalize(input: BehaviourInput, today: DayKey): BehaviourInput {
  const name = input.name.trim();
  if (name.length === 0 || [...name].length > MAX_NAME) invalid(`Name must be 1 to ${MAX_NAME} characters.`);
  if (lastEmoji(input.emoji) !== input.emoji) invalid("Emoji must be a single emoji.");
  checkDay(input.startedOn, "In recovery since");
  if (input.startedOn > today) invalid("In recovery since can't be in the future.");
  if (input.wins.length > MAX_WINS) invalid(`Up to ${MAX_WINS} wins.`);
  return {
    name,
    emoji: input.emoji,
    startedOn: input.startedOn,
    history: normalizeHistory(input.history),
    wins: input.wins.map(normalizeWin),
  };
}

function historyColumns(h: History): [number | null, number | null, number] {
  if (h?.kind === "length") return [h.years, h.months, 0];
  if (h?.kind === "always") return [null, null, 1];
  return [null, null, 0];
}

function toHistory(r: BehaviourRow): History {
  if (r.history_always === 1) return { kind: "always" };
  if (r.history_years !== null || r.history_months !== null) {
    return { kind: "length", years: r.history_years ?? 0, months: r.history_months ?? 0 };
  }
  return null;
}

const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(", ");

/** Behaviour rows with their wins and rates (first rate, then by day). */
async function hydrate(q: Db, rows: BehaviourRow[]): Promise<Behaviour[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const marks = placeholders(ids.length);
  const winRows = await q.all<WinRow>(
    `SELECT id, behaviour_id, position, kind, unit, object, per FROM recovery_wins
     WHERE behaviour_id IN (${marks}) ORDER BY position`,
    ids,
  );
  const rateRows = await q.all<RateRow>(
    `SELECT r.win_id, r.effective_from, r.amount FROM recovery_win_rates r JOIN recovery_wins w ON w.id = r.win_id
     WHERE w.behaviour_id IN (${marks}) ORDER BY r.effective_from IS NOT NULL, r.effective_from`,
    ids,
  );
  const wins = new Map<string, Win[]>(ids.map((id) => [id, []]));
  const byId = new Map<string, Win>();
  for (const w of winRows) {
    const win: Win = {
      id: w.id,
      position: w.position,
      kind: w.kind as WinKind,
      unit: w.unit,
      object: w.object,
      per: w.per as WinPer,
      rates: [],
    };
    byId.set(w.id, win);
    wins.get(w.behaviour_id)!.push(win);
  }
  for (const r of rateRows) byId.get(r.win_id)?.rates.push({ effectiveFrom: r.effective_from, amount: r.amount });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    emoji: r.emoji,
    startedOn: r.started_on,
    history: toHistory(r),
    createdOn: r.created_on,
    cleanEmittedThrough: r.clean_emitted_through,
    archivedAt: r.archived_at,
    position: r.position,
    wins: wins.get(r.id)!,
  }));
}

async function insertWin(tx: Db, behaviourId: string, id: string, position: number, w: WinInput, ts: number) {
  await tx.run(
    `INSERT INTO recovery_wins (id, behaviour_id, position, kind, unit, object, per, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, behaviourId, position, w.kind, w.unit, w.object, w.per, ts],
  );
  await tx.run("INSERT INTO recovery_win_rates (win_id, effective_from, amount) VALUES (?, NULL, ?)", [id, w.amount]);
}

function parseSet(raw: string | null): Set<string> {
  if (raw === null) return new Set();
  try {
    const v: unknown = JSON.parse(raw);
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** Kept per context so writes made by the shared service (e.g. from `activate`) reach every subscriber. */
const listenerSets = new WeakMap<PluginContext, Set<() => void>>();

function listenersOf(ctx: PluginContext): Set<() => void> {
  let set = listenerSets.get(ctx);
  if (!set) listenerSets.set(ctx, (set = new Set()));
  return set;
}

/**
 * Catch-ups, archiving and slip changes for one context run one after another, so two overlapping catch-ups
 * never emit a day twice and a slip never lands while a catch-up is emitting from an older list of slips.
 */
const catchUpTails = new WeakMap<PluginContext, Promise<unknown>>();

function serial<T>(ctx: PluginContext, task: () => Promise<T>): Promise<T> {
  const run = (catchUpTails.get(ctx) ?? Promise.resolve()).then(task);
  catchUpTails.set(
    ctx,
    run.catch(() => undefined),
  );
  return run;
}

export function createRecoveryService(
  ctx: PluginContext,
  deps: { now?: () => number; randomId?: () => string; today?: () => DayKey } = {},
): RecoveryService {
  const now = deps.now ?? Date.now;
  const randomId = deps.randomId ?? (() => Crypto.randomUUID());
  const today = deps.today ?? (() => dayKey(new Date(now())));
  const listeners = listenersOf(ctx);
  const notify = () => {
    for (const l of [...listeners]) l();
  };
  const db = ctx.db;

  async function loadOne(q: Db, id: string): Promise<Behaviour | null> {
    const row = await q.first<BehaviourRow>("SELECT * FROM recovery_behaviours WHERE id = ?", [id]);
    return row ? (await hydrate(q, [row]))[0] : null;
  }

  async function list(o: { includeArchived?: boolean } = {}): Promise<Behaviour[]> {
    const rows = await db.all<BehaviourRow>(
      `SELECT * FROM recovery_behaviours ${o.includeArchived ? "" : "WHERE archived_at IS NULL"}
       ORDER BY position, created_at, rowid`,
    );
    return hydrate(db, rows);
  }

  async function slips(id: string): Promise<DayKey[]> {
    const rows = await db.all<{ day: string }>(
      "SELECT day FROM recovery_slips WHERE behaviour_id = ? ORDER BY day DESC",
      [id],
    );
    return rows.map((r) => r.day);
  }

  async function runCatchUp(): Promise<void> {
    const day = today();
    const yesterday = shiftDay(day, -1);
    let wrote = false;
    const setMarker = async (id: string, through: DayKey) => {
      await db.run("UPDATE recovery_behaviours SET clean_emitted_through = ? WHERE id = ?", [through, id]);
      wrote = true;
    };
    try {
      for (const b of await list()) {
        const owed = cleanDaysToEmit(b, new Set(await slips(b.id)), day);
        // The marker means "processed through": it ends at yesterday even when the last days were slips. It is
        // written before each batch is emitted, so a crash mid-batch loses those days rather than emitting them
        // twice (consumers award at most once anyway).
        for (let i = 0; i < owed.length; i += CATCH_UP_BATCH) {
          const batch = owed.slice(i, i + CATCH_UP_BATCH);
          await setMarker(b.id, i + CATCH_UP_BATCH >= owed.length ? yesterday : batch.at(-1)!);
          for (const d of batch) await ctx.bus.emit("recovery.cleanDay", { behaviourId: b.id, day: d });
        }
        if (owed.length === 0 && (b.cleanEmittedThrough === null || b.cleanEmittedThrough < yesterday)) {
          await setMarker(b.id, yesterday);
        }
        const emitted = parseSet(await ctx.settings.get(emittedKey(b.id)));
        const due = reachedMilestones(b.startedOn, day).filter((m) => m.day >= b.createdOn && !emitted.has(m.key));
        if (due.length === 0) continue;
        await ctx.settings.set(emittedKey(b.id), JSON.stringify([...emitted, ...due.map((m) => m.key)]));
        wrote = true;
        for (const m of due) await ctx.bus.emit("recovery.milestone", { behaviourId: b.id, days: m.days });
      }
    } finally {
      if (wrote) notify();
    }
  }

  return {
    list,
    get: (id) => loadOne(db, id),
    async create(raw) {
      const day = today();
      const b = normalize(raw, day);
      const id = randomId();
      const ts = now();
      const wins: Win[] = b.wins.map((w, position) => ({
        id: randomId(),
        position,
        kind: w.kind,
        unit: w.unit,
        object: w.object,
        per: w.per,
        rates: [{ effectiveFrom: null, amount: w.amount }],
      }));
      const [years, months, always] = historyColumns(b.history);
      let position = 0;
      await db.transaction(async (tx) => {
        const p = await tx.first<{ p: number }>("SELECT COALESCE(MAX(position), -1) + 1 AS p FROM recovery_behaviours");
        position = p?.p ?? 0;
        await tx.run(
          `INSERT INTO recovery_behaviours (id, name, emoji, started_on, history_years, history_months, history_always,
             position, created_on, clean_emitted_through, archived_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
          [id, b.name, b.emoji, b.startedOn, years, months, always, position, day, ts, ts],
        );
        for (const [i, w] of wins.entries()) await insertWin(tx, id, w.id, w.position, b.wins[i], ts);
      });
      notify();
      await ctx.bus.emit("recovery.created", { behaviourId: id });
      return {
        id,
        name: b.name,
        emoji: b.emoji,
        startedOn: b.startedOn,
        history: b.history,
        createdOn: day,
        cleanEmittedThrough: null,
        archivedAt: null,
        position,
        wins,
      };
    },
    async update(id, raw) {
      const day = today();
      const b = normalize(raw, day);
      const ts = now();
      const [years, months, always] = historyColumns(b.history);
      let old: Behaviour | null = null;
      let updated: Behaviour | null = null;
      await db.transaction(async (tx) => {
        old = await loadOne(tx, id);
        if (!old) invalid(`Behaviour "${id}" not found.`);
        const current = new Map(old.wins.map((w) => [w.id, w]));
        const kept = b.wins.flatMap((w) => (w.id ? [w.id] : []));
        if (kept.some((wid) => !current.has(wid))) invalid("Unknown win.");
        if (new Set(kept).size !== kept.length) invalid("A win appears twice.");
        for (const w of old.wins) {
          if (kept.includes(w.id)) continue;
          await tx.run("DELETE FROM recovery_win_rates WHERE win_id = ?", [w.id]);
          await tx.run("DELETE FROM recovery_wins WHERE id = ?", [w.id]);
        }
        for (const [position, w] of b.wins.entries()) {
          const existing = w.id ? current.get(w.id) : undefined;
          if (!existing) {
            await insertWin(tx, id, randomId(), position, w, ts);
            continue;
          }
          await tx.run("UPDATE recovery_wins SET position = ?, kind = ?, unit = ?, object = ?, per = ? WHERE id = ?", [
            position, w.kind, w.unit, w.object, w.per, existing.id,
          ]);
          // Rates come back first rate first, then by day: the last one is the amount in use now.
          if (existing.rates.at(-1)?.amount !== w.amount) {
            await tx.run(
              `INSERT INTO recovery_win_rates (win_id, effective_from, amount) VALUES (?, ?, ?)
               ON CONFLICT (win_id, effective_from) DO UPDATE SET amount = excluded.amount`,
              [existing.id, day, w.amount],
            );
          }
        }
        await tx.run(
          `UPDATE recovery_behaviours SET name = ?, emoji = ?, started_on = ?, history_years = ?, history_months = ?,
             history_always = ?, updated_at = ? WHERE id = ?`,
          [b.name, b.emoji, b.startedOn, years, months, always, ts, id],
        );
        updated = await loadOne(tx, id);
      });
      const before = old as Behaviour | null;
      const after = updated as Behaviour | null;
      if (!before || !after) return invalid(`Behaviour "${id}" not found.`);
      notify();
      if (after.name !== before.name || after.emoji !== before.emoji) {
        await ctx.bus.emit("entryLink.labelChanged", {
          pluginId: "recovery",
          refId: id,
          label: after.name,
          emoji: after.emoji,
        });
      }
      return after;
    },
    setArchived: (id, archived) =>
      serial(ctx, async () => {
        const b = (await loadOne(db, id)) ?? invalid(`Behaviour "${id}" not found.`);
        if ((b.archivedAt !== null) === archived) return;
        if (archived) {
          await runCatchUp();
          const ts = now();
          await db.run("UPDATE recovery_behaviours SET archived_at = ?, updated_at = ? WHERE id = ?", [ts, ts, id]);
        } else {
          const ts = now();
          const from = dayKey(new Date(b.archivedAt!));
          const yesterday = shiftDay(today(), -1);
          await db.transaction(async (tx) => {
            if (from <= yesterday) {
              await tx.run(
                `INSERT INTO recovery_archived_ranges (behaviour_id, from_day, until_day) VALUES (?, ?, ?)
                 ON CONFLICT (behaviour_id, from_day) DO UPDATE SET until_day = MAX(until_day, excluded.until_day)`,
                [id, from, yesterday],
              );
            }
            await tx.run(
              "UPDATE recovery_behaviours SET archived_at = NULL, clean_emitted_through = ?, updated_at = ? WHERE id = ?",
              [yesterday, ts, id],
            );
          });
        }
        notify();
      }),
    async remove(id) {
      await db.transaction(async (tx) => {
        await tx.run(
          "DELETE FROM recovery_win_rates WHERE win_id IN (SELECT id FROM recovery_wins WHERE behaviour_id = ?)",
          [id],
        );
        for (const table of ["recovery_wins", "recovery_slips", "recovery_entry_links", "recovery_archived_ranges"]) {
          await tx.run(`DELETE FROM ${table} WHERE behaviour_id = ?`, [id]);
        }
        await tx.run("DELETE FROM recovery_behaviours WHERE id = ?", [id]);
      });
      try {
        // Milestone bookkeeping goes with the behaviour. A key left behind is harmless, so a failure here
        // doesn't fail the delete.
        await ctx.settings.setMany({ [emittedKey(id)]: null, [shownKey(id)]: null });
      } catch (e) {
        console.warn("[Recovery] couldn't forget a deleted behaviour's milestones", e);
      } finally {
        notify();
      }
    },
    logSlip: (id, day) =>
      serial(ctx, async () => {
        checkDay(day, "Day");
        if (day > today()) invalid("A slip can't be logged for a future day.");
        let added = false;
        await db.transaction(async (tx) => {
          const row = await tx.first<{ started_on: string }>(
            "SELECT started_on FROM recovery_behaviours WHERE id = ?",
            [id],
          );
          if (!row) invalid(`Behaviour "${id}" not found.`);
          if (day < row.started_on) invalid("A slip can't be logged before the start date.");
          const { changes } = await tx.run(
            "INSERT OR IGNORE INTO recovery_slips (behaviour_id, day, created_at) VALUES (?, ?, ?)",
            [id, day, now()],
          );
          added = changes > 0;
        });
        if (added) {
          notify();
          await ctx.bus.emit("recovery.slip", { behaviourId: id, day });
        }
        return { added };
      }),
    removeSlip: (id, day) =>
      serial(ctx, async () => {
        let removed = false;
        let owed = false;
        await db.transaction(async (tx) => {
          const row = await tx.first<BehaviourRow>("SELECT * FROM recovery_behaviours WHERE id = ?", [id]);
          const { changes } = await tx.run("DELETE FROM recovery_slips WHERE behaviour_id = ? AND day = ?", [id, day]);
          removed = changes > 0;
          // A day catch-up already passed over is owed its clean-day event now. Days before the behaviour was
          // added, or before its start date, are never clean-day events, and neither is an archived day.
          const through = row?.clean_emitted_through ?? null;
          const processed =
            row !== null && through !== null && day >= row.created_on && day >= row.started_on && day <= through;
          if (!processed || row.archived_at !== null) return;
          const archived = await tx.first(
            "SELECT 1 FROM recovery_archived_ranges WHERE behaviour_id = ? AND from_day <= ? AND until_day >= ?",
            [id, day, day],
          );
          owed = archived === null;
        });
        if (!removed) return;
        notify();
        await ctx.bus.emit("recovery.slipRemoved", { behaviourId: id, day });
        if (owed) await ctx.bus.emit("recovery.cleanDay", { behaviourId: id, day });
      }),
    slips,
    async totals(b) {
      const slipDays = new Set(await slips(b.id));
      const day = today();
      return b.wins.map((w) => ({ winId: w.id, total: winTotal(w, b.startedOn, slipDays, day) }));
    },
    catchUp: () => serial(ctx, runCatchUp),
    async markOpened(day) {
      checkDay(day, "Day");
      await ctx.settings.set(OPENED_DAY, day);
      notify();
    },
    lastOpened: () => ctx.settings.get(OPENED_DAY),
    async shownMilestones(id) {
      return parseSet(await ctx.settings.get(shownKey(id)));
    },
    async markMilestoneShown(id, key) {
      const shown = parseSet(await ctx.settings.get(shownKey(id)));
      if (shown.has(key)) return;
      await ctx.settings.set(shownKey(id), JSON.stringify([...shown, key]));
      notify();
    },
    async linkedEntries(id) {
      const rows = await db.all<{ entry_id: string; type_id: string | null; day: string; created_at: number }>(
        `SELECT entry_id, type_id, day, created_at FROM recovery_entry_links
         WHERE behaviour_id = ? ORDER BY day DESC, created_at DESC, rowid DESC`,
        [id],
      );
      return rows.map((r) => ({ entryId: r.entry_id, typeId: r.type_id, day: r.day, createdAt: r.created_at }));
    },
    async indexLink(e) {
      for (const l of e.links) {
        if (l.pluginId !== "recovery") continue;
        if (!(await db.first("SELECT 1 FROM recovery_behaviours WHERE id = ?", [l.refId]))) continue;
        const { changes } = await db.run(
          `INSERT OR IGNORE INTO recovery_entry_links (entry_id, behaviour_id, type_id, day, created_at)
           VALUES (?, ?, ?, ?, ?)`,
          [e.entryId, l.refId, e.typeId ?? null, e.day, now()],
        );
        if (changes > 0) notify();
        return;
      }
    },
    async dropLink(entryId) {
      const { changes } = await db.run("DELETE FROM recovery_entry_links WHERE entry_id = ?", [entryId]);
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

const services = new WeakMap<PluginContext, RecoveryService>();

/** One service per context, so every screen and `activate` share the same subscribers. */
export function getRecoveryService(ctx: PluginContext): RecoveryService {
  let s = services.get(ctx);
  if (!s) services.set(ctx, (s = createRecoveryService(ctx)));
  return s;
}
