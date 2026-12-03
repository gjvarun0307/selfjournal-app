import { dayKey, type DayKey } from "@/core/days/days";
import type { Db } from "@/core/db/types";
import type { PluginContext } from "@/core/plugins/types";
import type { AchievementDef, RewardSource, Tier, XpRule } from "@/core/rewards/types";

import type { Celebration } from "./banners";
import { levelFor, tierXp } from "./levels";
import { inWindow, platinumDue } from "./platinum";

export interface Unlock {
  achievementId: string;
  pluginId: string;
  title: string;
  tier: Tier;
  icon: string;
  day: DayKey;
  createdAt: number;
}

export interface TrophyRow {
  id: string;
  title: string;
  description: string;
  icon: string;
  tier: Tier;
  hidden: boolean;
  unlocked: Unlock | null;
  /** Best-so-far against the target, for a locked trophy counted beyond 1; null otherwise. */
  progress: { best: number; target: number } | null;
}

export interface TrophyGroup {
  pluginId: string;
  pluginName: string;
  enabled: boolean;
  /** Platinum first, then declaration order, then earned trophies no longer declared; locked hidden ones left out. */
  trophies: TrophyRow[];
  earned: number;
  total: number;
  hiddenLocked: number;
}

export interface GamificationService {
  /** Queued. Awards the rule's XP at most once per key, inside its window and daily cap, then checks the plugin. */
  award(rule: XpRule, pluginId: string, payload: unknown): Promise<void>;
  /** Queued. Measures each enabled source (default: all of them) and unlocks what its best-so-far reaches. */
  check(pluginIds?: string[]): Promise<void>;
  summary(): Promise<{ xp: number; level: number; floor: number; next: number }>;
  /** Newest first. */
  unlocks(): Promise<Unlock[]>;
  trophyCase(): Promise<TrophyGroup[]>;
  /** Unlocks and level-ups waiting to be shown; the call empties the buffer. */
  takeCelebrations(): Celebration[];
  /** Called after any award or new celebration. */
  subscribe(listener: () => void): () => void;
}

interface UnlockRow {
  plugin_id: string;
  rule_id: string;
  day: string;
  title: string | null;
  tier: string | null;
  icon: string | null;
  created_at: number;
}

const platinumId = (pluginId: string) => `${pluginId}.platinum`;

// One queue for every award and check, so caps, unlock checks and level-up detection never interleave (design §9).
let tail: Promise<void> = Promise.resolve();

function enqueue(task: () => Promise<void>): Promise<void> {
  const run = tail.then(task);
  tail = run.catch(() => undefined);
  return run;
}

/** Resolves once every queued award and check has finished. */
export async function gamificationSettled(): Promise<void> {
  let seen: Promise<void>;
  do {
    seen = tail;
    await seen;
  } while (seen !== tail);
}

/** Kept per context, so the service `activate` uses and the one screens use share listeners and celebrations. */
interface SharedState {
  listeners: Set<() => void>;
  celebrations: Celebration[];
}

const states = new WeakMap<PluginContext, SharedState>();

function stateOf(ctx: PluginContext): SharedState {
  let s = states.get(ctx);
  if (!s) states.set(ctx, (s = { listeners: new Set(), celebrations: [] }));
  return s;
}

async function totalXp(q: Db): Promise<number> {
  const row = await q.first<{ xp: number | null }>("SELECT SUM(xp) AS xp FROM gamification_awards");
  return row?.xp ?? 0;
}

function toUnlock(r: UnlockRow): Unlock {
  return {
    achievementId: r.rule_id,
    pluginId: r.plugin_id,
    title: r.title ?? r.rule_id,
    tier: (r.tier ?? "bronze") as Tier,
    icon: r.icon ?? "🏆",
    day: r.day,
    createdAt: r.created_at,
  };
}

function platinumOf(source: Pick<RewardSource, "pluginId" | "pluginName" | "rewards">) {
  const p = source.rewards.platinum;
  return {
    id: platinumId(source.pluginId),
    title: p?.title ?? `${source.pluginName} platinum`,
    description: p?.description ?? `Every trophy in ${source.pluginName}.`,
    icon: p?.icon ?? "🏆",
  };
}

export function createGamificationService(
  ctx: PluginContext,
  deps: { now?: () => number; today?: () => DayKey } = {},
): GamificationService {
  const now = deps.now ?? Date.now;
  const today = deps.today ?? (() => dayKey(new Date(now())));
  const db = ctx.db;
  const state = stateOf(ctx);
  const notify = () => {
    for (const l of [...state.listeners]) l();
  };

  async function levelUp(before: number): Promise<boolean> {
    const level = levelFor(await totalXp(db)).level;
    if (level <= before) return false;
    state.celebrations.push({ kind: "level", level });
    await ctx.bus.emit("gamification.levelUp", { level });
    return true;
  }

  async function runAward(rule: XpRule, pluginId: string, payload: unknown): Promise<void> {
    const p = payload as never;
    const day = rule.day ? rule.day(p) : today();
    if (!inWindow(day, today(), rule.pastDays)) return;
    const key = `xp:${rule.id}:${rule.key(p)}`;
    const before = levelFor(await totalXp(db)).level;
    let inserted = false;
    await db.transaction(async (tx) => {
      if (rule.dailyCap !== undefined) {
        const row = await tx.first<{ n: number }>(
          "SELECT COUNT(*) AS n FROM gamification_awards WHERE rule_id = ? AND day = ? AND kind = 'xp'",
          [rule.id, day],
        );
        if ((row?.n ?? 0) >= rule.dailyCap) return;
      }
      const res = await tx.run(
        `INSERT OR IGNORE INTO gamification_awards (key, kind, plugin_id, rule_id, xp, day, created_at)
         VALUES (?, 'xp', ?, ?, ?, ?, ?)`,
        [key, pluginId, rule.id, rule.xp, day, now()],
      );
      inserted = res.changes > 0;
    });
    if (!inserted) return;
    await levelUp(before);
    notify();
  }

  /** Measures one source and writes its progress and unlocks in one transaction. Returns the new unlocks. */
  async function checkSource(source: RewardSource): Promise<Unlock[]> {
    const measured = await source.measure();
    const { pluginId, rewards } = source;
    const day = today();
    const at = now();
    const unlocks: Unlock[] = [];
    let raised = false;
    await db.transaction(async (tx) => {
      for (const [measure, value] of Object.entries(measured)) {
        if (typeof value !== "number" || !Number.isFinite(value)) continue;
        const res = await tx.run(
          `INSERT INTO gamification_progress (plugin_id, measure, best, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (plugin_id, measure) DO UPDATE SET best = excluded.best, updated_at = excluded.updated_at
           WHERE excluded.best > gamification_progress.best`,
          [pluginId, measure, value, at],
        );
        if (res.changes > 0) raised = true;
      }
      const best = new Map(
        (
          await tx.all<{ measure: string; best: number }>(
            "SELECT measure, best FROM gamification_progress WHERE plugin_id = ?",
            [pluginId],
          )
        ).map((r) => [r.measure, r.best]),
      );
      const unlocked = new Set(
        (
          await tx.all<{ rule_id: string }>(
            "SELECT rule_id FROM gamification_awards WHERE kind = 'unlock' AND plugin_id = ?",
            [pluginId],
          )
        ).map((r) => r.rule_id),
      );
      const insert = async (id: string, title: string, tier: Tier, icon: string) => {
        const res = await tx.run(
          `INSERT OR IGNORE INTO gamification_awards (key, kind, plugin_id, rule_id, xp, day, title, tier, icon, created_at)
           VALUES (?, 'unlock', ?, ?, ?, ?, ?, ?, ?, ?)`,
          [`unlock:${id}`, pluginId, id, tierXp[tier], day, title, tier, icon, at],
        );
        if (res.changes > 0) {
          unlocked.add(id);
          unlocks.push({ achievementId: id, pluginId, title, tier, icon, day, createdAt: at });
        }
      };
      for (const a of rewards.achievements) {
        if (!unlocked.has(a.id) && (best.get(a.measure) ?? 0) >= a.target) {
          await insert(a.id, a.title, a.tier, a.icon);
        }
      }
      const plat = platinumOf(source);
      if (!unlocked.has(plat.id) && platinumDue(rewards.achievements, unlocked)) {
        await insert(plat.id, plat.title, "platinum", plat.icon);
      }
    });
    if (raised && unlocks.length === 0) notify();
    return unlocks;
  }

  async function runCheck(pluginIds?: string[]): Promise<void> {
    const sources = ctx.plugins
      .rewardSources()
      .filter((s) => s.enabled && (!pluginIds || pluginIds.includes(s.pluginId)));
    if (sources.length === 0) return;
    const before = levelFor(await totalXp(db)).level;
    let changed = false;
    for (const source of sources) {
      let unlocks: Unlock[];
      try {
        unlocks = await checkSource(source);
      } catch (e) {
        console.warn(`[Gamification] couldn't check ${source.pluginId}`, e);
        continue;
      }
      if (!source.rewards.quiet) {
        for (const u of unlocks) {
          state.celebrations.push({ kind: "unlock", achievementId: u.achievementId, title: u.title, tier: u.tier, icon: u.icon });
        }
      }
      for (const u of unlocks) {
        await ctx.bus.emit("gamification.unlocked", {
          achievementId: u.achievementId,
          pluginId: u.pluginId,
          tier: u.tier,
          day: u.day,
        });
      }
      if (unlocks.length > 0) changed = true;
    }
    if (changed) {
      await levelUp(before);
      notify();
    }
  }

  async function unlockRows(): Promise<UnlockRow[]> {
    return db.all<UnlockRow>(
      `SELECT plugin_id, rule_id, day, title, tier, icon, created_at FROM gamification_awards
       WHERE kind = 'unlock' ORDER BY created_at DESC, rowid DESC`,
    );
  }

  async function trophyCase(): Promise<TrophyGroup[]> {
    const rows = await unlockRows();
    const progress = await db.all<{ plugin_id: string; measure: string; best: number }>(
      "SELECT plugin_id, measure, best FROM gamification_progress",
    );
    const bestOf = (pluginId: string, measure: string) =>
      progress.find((r) => r.plugin_id === pluginId && r.measure === measure)?.best ?? 0;
    const groups: TrophyGroup[] = [];
    const sources = ctx.plugins.rewardSources();
    const byPlugin = (pluginId: string) =>
      rows.filter((r) => r.plugin_id === pluginId).sort((a, b) => a.created_at - b.created_at);

    for (const s of sources) {
      const earned = new Map(byPlugin(s.pluginId).map((r) => [r.rule_id, toUnlock(r)]));
      const defs = s.rewards.achievements;
      const plat = platinumOf(s);
      const visible = defs.filter((d) => !d.hidden);
      const hasPlatinum = visible.length > 0 || earned.has(plat.id);
      const row = (d: Pick<AchievementDef, "id" | "title" | "description" | "icon" | "hidden">, tier: Tier,
        progress: { best: number; target: number } | null): TrophyRow => {
        const unlocked = earned.get(d.id) ?? null;
        return {
          id: d.id, title: d.title, description: d.description, icon: d.icon, tier, hidden: !!d.hidden,
          unlocked, progress: unlocked ? null : progress,
        };
      };
      const all: TrophyRow[] = [];
      if (hasPlatinum) {
        const done = visible.filter((d) => earned.has(d.id)).length;
        all.push(row(plat, "platinum", visible.length > 1 ? { best: done, target: visible.length } : null));
      }
      for (const d of defs) {
        const best = Math.min(bestOf(s.pluginId, d.measure), d.target);
        all.push(row(d, d.tier, d.target > 1 ? { best, target: d.target } : null));
      }
      const declared = new Set([plat.id, ...defs.map((d) => d.id)]);
      const orphans = [...earned.values()].filter((u) => !declared.has(u.achievementId)).map(orphanRow);
      all.push(...orphans);
      const earnedCount = all.filter((t) => t.unlocked).length;
      // A turned-off plugin shows only what was earned, so with nothing earned it has no group.
      if (all.length === 0 || (!s.enabled && earnedCount === 0)) continue;
      const shown = all.filter((t) => t.unlocked || (s.enabled && !t.hidden));
      groups.push({
        pluginId: s.pluginId,
        pluginName: s.pluginName,
        enabled: s.enabled,
        trophies: shown,
        earned: earnedCount,
        total: all.length,
        hiddenLocked: s.enabled ? all.filter((t) => t.hidden && !t.unlocked).length : 0,
      });
    }

    // Trophies from a plugin that no longer exists stay, under their stored titles.
    const known = new Set(sources.map((s) => s.pluginId));
    const gone = [...new Set(rows.map((r) => r.plugin_id))].filter((id) => !known.has(id));
    for (const pluginId of gone) {
      const trophies = byPlugin(pluginId).map((r) => orphanRow(toUnlock(r)));
      groups.push({
        pluginId, pluginName: pluginId, enabled: false, trophies,
        earned: trophies.length, total: trophies.length, hiddenLocked: 0,
      });
    }
    return groups;
  }

  // Checks queued and not started yet, by plugin ids ("*" = all). A check that hasn't started will still see
  // every award and change before it, so a burst of awards (a catch-up of many clean days) shares one check.
  const pendingChecks = new Map<string, Promise<void>>();

  function queueCheck(pluginIds?: string[]): Promise<void> {
    const key = pluginIds ? [...pluginIds].sort().join(",") : "*";
    const pending = pendingChecks.get(key) ?? pendingChecks.get("*");
    if (pending) return pending;
    const run = enqueue(async () => {
      pendingChecks.delete(key);
      try {
        await runCheck(pluginIds);
      } catch (e) {
        console.warn("[Gamification] couldn't check", e);
      }
    });
    pendingChecks.set(key, run);
    return run;
  }

  return {
    award: (rule, pluginId, payload) => {
      let checked: Promise<void> = Promise.resolve();
      return enqueue(async () => {
        try {
          await runAward(rule, pluginId, payload);
        } catch (e) {
          console.warn(`[Gamification] couldn't award ${rule.id}`, e);
        }
        // Queued from inside the award, so any check it joins runs after this award (never before it).
        checked = queueCheck([pluginId]);
      }).then(() => checked);
    },
    check: (pluginIds) => queueCheck(pluginIds),
    async summary() {
      const xp = await totalXp(db);
      return { xp, ...levelFor(xp) };
    },
    async unlocks() {
      return (await unlockRows()).map(toUnlock);
    },
    trophyCase,
    takeCelebrations() {
      return state.celebrations.splice(0);
    },
    subscribe(listener) {
      state.listeners.add(listener);
      return () => {
        state.listeners.delete(listener);
      };
    },
  };
}

function orphanRow(u: Unlock): TrophyRow {
  return {
    id: u.achievementId, title: u.title, description: "", icon: u.icon, tier: u.tier, hidden: false,
    unlocked: u, progress: null,
  };
}

const services = new WeakMap<PluginContext, GamificationService>();

/** One service per context. */
export function getGamificationService(ctx: PluginContext): GamificationService {
  let svc = services.get(ctx);
  if (!svc) services.set(ctx, (svc = createGamificationService(ctx)));
  return svc;
}
