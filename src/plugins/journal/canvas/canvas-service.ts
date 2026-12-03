import * as Crypto from "expo-crypto";

import type { DayKey } from "@/core/days/days";
import type { EntryTypeDefinition } from "@/core/entry-types/types";
import type { PluginContext } from "@/core/plugins/types";
import { getJournalService } from "../journal-service";
import { contentBottom, pageHeight } from "./geometry";
import { planReconcile, type ReconcilePlan } from "./reconcile";
import type { CanvasDay, CanvasFrame, CanvasItem, ItemKind, ItemStyle, JournalView } from "./types";

export interface CanvasService {
  /** Reconciles the day's canvas with its entries (one transaction) and returns it. Never notifies. */
  load(day: DayKey, viewportUnits?: number): Promise<CanvasDay>;
  view(): Promise<JournalView>;
  setView(v: JournalView): Promise<void>;
  subscribe(listener: () => void): () => void;
}

/** Journal setting holding the chosen view (D8). */
const VIEW_KEY = "view";
/** Window height / width when the caller doesn't say. */
const DEFAULT_VIEWPORT_UNITS = 2;

interface FrameRow {
  entry_id: string;
  day: string;
  x: number;
  y: number;
  w: number;
  h: number;
  sized: number;
  created_at: number;
}

interface ItemRow {
  id: string;
  day: string;
  entry_id: string | null;
  kind: string;
  source: string | null;
  body: string | null;
  style: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  font: number | null;
  z: number;
  hidden: number;
  touched: number;
}

const toFrame = (r: FrameRow): CanvasFrame => ({
  entryId: r.entry_id,
  day: r.day,
  x: r.x,
  y: r.y,
  w: r.w,
  h: r.h,
  sized: r.sized === 1,
  createdAt: r.created_at,
});

const toItem = (r: ItemRow): CanvasItem => ({
  id: r.id,
  day: r.day,
  entryId: r.entry_id,
  kind: r.kind as ItemKind,
  source: r.source,
  body: r.body,
  style: JSON.parse(r.style) as ItemStyle,
  x: r.x,
  y: r.y,
  w: r.w,
  h: r.h,
  rotation: r.rotation,
  font: r.font,
  z: r.z,
  hidden: r.hidden === 1,
  touched: r.touched === 1,
});

const isEmpty = (p: ReconcilePlan) => Object.values(p).every((list: unknown[]) => list.length === 0);

export function createCanvasService(
  ctx: PluginContext,
  lookupType: (id: string) => EntryTypeDefinition | undefined,
  opts: { now?(): number; randomId?(): string } = {},
): CanvasService {
  const now = opts.now ?? Date.now;
  const randomId = opts.randomId ?? (() => Crypto.randomUUID());
  const journal = getJournalService(ctx, lookupType);
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const l of [...listeners]) l();
  };

  /** Loads run one at a time, so two overlapping reconciles never insert the same frame. */
  let chain: Promise<unknown> = Promise.resolve();
  function serial<T>(work: () => Promise<T>): Promise<T> {
    const run = chain.then(work);
    chain = run.catch(() => undefined);
    return run;
  }

  async function readRows(day: DayKey) {
    const frames = await ctx.db.all<FrameRow>(
      "SELECT * FROM journal_frames WHERE day = ? ORDER BY created_at, rowid",
      [day],
    );
    const items = await ctx.db.all<ItemRow>(
      "SELECT * FROM journal_canvas_items WHERE day = ? ORDER BY z, rowid",
      [day],
    );
    return { frames: frames.map(toFrame), items: items.map(toItem) };
  }

  async function applyPlan(plan: ReconcilePlan, items: CanvasItem[]): Promise<void> {
    const ts = now();
    let z = items.length > 0 ? Math.max(...items.map((i) => i.z)) : 0;
    await ctx.db.transaction(async (tx) => {
      for (const id of plan.deleteFrameIds) await tx.run("DELETE FROM journal_frames WHERE entry_id = ?", [id]);
      for (const id of plan.deleteItemIds) await tx.run("DELETE FROM journal_canvas_items WHERE id = ?", [id]);
      for (const f of plan.insertFrames) {
        await tx.run(
          "INSERT INTO journal_frames (entry_id, day, x, y, w, h, sized, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [f.entryId, f.day, f.x, f.y, f.w, f.h, f.sized ? 1 : 0, ts],
        );
      }
      for (const f of plan.updateFrames) {
        await tx.run("UPDATE journal_frames SET x = ?, y = ?, w = ?, h = ?, sized = ? WHERE entry_id = ?", [
          f.x,
          f.y,
          f.w,
          f.h,
          f.sized ? 1 : 0,
          f.entryId,
        ]);
      }
      for (const u of plan.updateItems) {
        const { x, y, w, h, rotation, font } = u.t;
        await tx.run(
          "UPDATE journal_canvas_items SET x = ?, y = ?, w = ?, h = ?, rotation = ?, font = ?, style = ?, updated_at = ? WHERE id = ?",
          [x, y, w, h, rotation, font, JSON.stringify(u.style), ts, u.id],
        );
      }
      for (const i of plan.insertItems) {
        await tx.run(
          `INSERT INTO journal_canvas_items (id, day, entry_id, kind, source, body, style, x, y, w, h, rotation, font, z,
             hidden, touched, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            randomId(),
            i.day,
            i.entryId,
            i.kind,
            i.source,
            i.body,
            JSON.stringify(i.style),
            i.x,
            i.y,
            i.w,
            i.h,
            i.rotation,
            i.font,
            ++z,
            i.hidden ? 1 : 0,
            i.touched ? 1 : 0,
            ts,
            ts,
          ],
        );
      }
    });
  }

  return {
    load(day, viewportUnits = DEFAULT_VIEWPORT_UNITS) {
      return serial(async () => {
        const entries = await journal.listDay(day);
        let { frames, items } = await readRows(day);
        const photoAspect: Record<string, number> = {};
        for (const e of entries) {
          for (const id of e.photoIds) {
            const info = await ctx.media.info(id);
            if (info && info.width > 0 && info.height > 0) photoAspect[id] = info.width / info.height;
          }
        }
        const plan = planReconcile({ entries, typeOf: lookupType, frames, items, photoAspect });
        if (!isEmpty(plan)) {
          await applyPlan(plan, items);
          ({ frames, items } = await readRows(day));
        }
        return {
          day,
          frames,
          items,
          entries: Object.fromEntries(entries.map((e) => [e.id, e])),
          height: pageHeight(contentBottom(frames, items), viewportUnits),
        };
      });
    },
    async view() {
      return (await ctx.settings.get(VIEW_KEY)) === "canvas" ? "canvas" : "cards";
    },
    async setView(v) {
      await ctx.settings.set(VIEW_KEY, v);
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const services = new WeakMap<PluginContext, CanvasService>();

/** One service per context, so every screen shares the same subscribers. */
export function getCanvasService(
  ctx: PluginContext,
  lookupType: (id: string) => EntryTypeDefinition | undefined,
): CanvasService {
  let s = services.get(ctx);
  if (!s) services.set(ctx, (s = createCanvasService(ctx, lookupType)));
  return s;
}
