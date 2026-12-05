import * as Crypto from "expo-crypto";

import type { DayKey } from "@/core/days/days";
import type { Db } from "@/core/db/types";
import type { EntryTypeDefinition } from "@/core/entry-types/types";
import type { PluginContext } from "@/core/plugins/types";
import { TAPE_COLORS, type TapeColor } from "@/theme/tokens";
import { getJournalService } from "../journal-service";
import { toDoodle, type DrawnStroke } from "./doodle";
import { clampFrame, clampItem, contentBottom, fullyInside, pageHeight } from "./geometry";
import { planReconcile, type ReconcilePlan } from "./reconcile";
import { estimateTextHeight, FONT } from "./text-size";
import { TAPE_HEIGHT, type CanvasDay, CanvasFrame, CanvasItem, ItemKind, ItemStyle, JournalView, Rect, StickerChoice, Transform } from "./types";

/**
 * All calls run one at a time, loads included. Each mutation is one transaction and notifies subscribers once,
 * after it commits.
 */
export interface CanvasService {
  /** Reconciles the day's canvas with its entries (one transaction) and returns it. Never notifies. */
  load(day: DayKey, viewportUnits?: number): Promise<CanvasDay>;
  /** Stores the clamped transform and marks the item touched (reconcile leaves its frame's layout alone). */
  setTransform(id: string, t: Transform): Promise<void>;
  /** Moves the frame (clamped) and, by the same applied delta, every item of the day fully inside it before. */
  moveFrame(entryId: string, dx: number, dy: number): Promise<void>;
  /** Clamps the size and marks the frame sized. Items stay where they are. */
  resizeFrame(entryId: string, w: number, h: number): Promise<void>;
  toFront(id: string): Promise<void>;
  toBack(id: string): Promise<void>;
  /** Linked items only; a day item is deleted instead. */
  hide(id: string): Promise<void>;
  showHidden(entryId: string): Promise<void>;
  /** A day text note centred on `at`, on top. The text is trimmed and must not be blank. */
  addText(day: DayKey, body: string, at: { x: number; y: number }, hand?: boolean): Promise<CanvasItem>;
  editText(id: string, body: string, hand?: boolean): Promise<void>;
  /** A day photo centred on `at`, on top; commits the (pending) media in the same transaction. */
  addPhoto(day: DayKey, mediaId: string, at: { x: number; y: number }): Promise<CanvasItem>;
  /** A day GIF centred on `at`, on top; commits the (pending) media in the same transaction. */
  addGif(day: DayKey, mediaId: string, at: { x: number; y: number }): Promise<CanvasItem>;
  /** Day items only. A day photo's or GIF's media is removed after the delete commits. */
  removeDayItem(id: string): Promise<void>;
  /** D6: the rendered height of a text item. Stored (and notified) only when it differs by more than 0.002. */
  reportHeight(id: string, h: number): Promise<void>;
  /** A sticker centred on `at`, on top. Tilts in -8..8 degrees while variation is on. */
  addSticker(day: DayKey, s: StickerChoice, at: { x: number; y: number }): Promise<CanvasItem>;
  /** A washi tape strip centred on `at`, on top. Tilts in -12..12 degrees while variation is on. */
  addTape(day: DayKey, color: TapeColor, at: { x: number; y: number }): Promise<CanvasItem>;
  /** A doodle at the strokes' own place, on top; null (nothing added) when there are no points. */
  addDoodle(day: DayKey, strokes: DrawnStroke[]): Promise<CanvasItem | null>;
  /** Whether layouts vary a little (default on). */
  variation(): Promise<boolean>;
  setVariation(on: boolean): Promise<void>;
  view(): Promise<JournalView>;
  setView(v: JournalView): Promise<void>;
  subscribe(listener: () => void): () => void;
}

/** A canvas call that can't apply: an unknown id, blank text, or an action the item's kind doesn't allow. */
export class CanvasInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CanvasInvalidError";
  }
}

/** Ids of the items a frame drag carries: those fully inside the frame, rotation included. Pure. */
export function carriedBy(frame: Rect, items: CanvasItem[]): string[] {
  return items.filter((i) => fullyInside(i, frame)).map((i) => i.id);
}

/** Journal setting holding the chosen view (D8). */
const VIEW_KEY = "view";
const VARIATION_KEY = "variation";
const STICKER_SIZE = 0.18;
const STICKER_TILT = 8;
const TAPE_W = 0.36;
const TAPE_TILT = 12;
/** Window height / width when the caller doesn't say. */
const DEFAULT_VIEWPORT_UNITS = 2;
/** D6: a reported height is stored only when it differs by more than this. */
const HEIGHT_EPS = 0.002;
const TEXT_W = 0.5;
const PHOTO_W = 0.45;
const DEFAULT_ASPECT = 4 / 3;
const GIF_W = 0.45;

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
  opts: { now?(): number; randomId?(): string; random?(): number } = {},
): CanvasService {
  const now = opts.now ?? Date.now;
  const randomId = opts.randomId ?? (() => Crypto.randomUUID());
  const random = opts.random ?? Math.random;
  const journal = getJournalService(ctx, lookupType);
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const l of [...listeners]) l();
  };

  /** The "Vary layouts a little" setting: on unless it was turned off (a failed read is the caller's). */
  async function readVariation(): Promise<boolean> {
    return (await ctx.settings.get(VARIATION_KEY)) !== "off";
  }

  /**
   * Loads and mutations run one at a time: two overlapping reconciles never insert the same frame, and a
   * reconcile planned before a drag commits never overwrites it.
   */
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
          [f.entryId, f.day, f.x, f.y, f.w, f.h, f.sized ? 1 : 0, f.createdAt],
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


  async function itemById(id: string): Promise<CanvasItem> {
    const row = await ctx.db.first<ItemRow>("SELECT * FROM journal_canvas_items WHERE id = ?", [id]);
    if (!row) throw new CanvasInvalidError(`Canvas item "${id}" not found.`);
    return toItem(row);
  }

  async function frameById(entryId: string): Promise<CanvasFrame> {
    const row = await ctx.db.first<FrameRow>("SELECT * FROM journal_frames WHERE entry_id = ?", [entryId]);
    if (!row) throw new CanvasInvalidError(`Frame for entry "${entryId}" not found.`);
    return toFrame(row);
  }

  async function dayItem(id: string): Promise<CanvasItem> {
    const item = await itemById(id);
    if (item.entryId !== null) throw new CanvasInvalidError("Only a day item can do this; it belongs to an entry.");
    return item;
  }

  function trimmed(body: string): string {
    const text = body.trim();
    if (text === "") throw new CanvasInvalidError("A note needs some text.");
    return text;
  }

  async function topZ(day: DayKey): Promise<number> {
    const row = await ctx.db.first<{ z: number | null }>("SELECT MAX(z) AS z FROM journal_canvas_items WHERE day = ?", [day]);
    return (row?.z ?? 0) + 1;
  }

  async function setZ(id: string, pick: "MAX" | "MIN", step: 1 | -1): Promise<void> {
    const item = await itemById(id);
    const row = await ctx.db.first<{ z: number }>(`SELECT ${pick}(z) AS z FROM journal_canvas_items WHERE day = ?`, [item.day]);
    await ctx.db.run("UPDATE journal_canvas_items SET z = ?, updated_at = ? WHERE id = ?", [row!.z + step, now(), id]);
    notify();
  }

  /** Writes a new day item; `commit` runs inside the same transaction. */
  async function insertDayItem(
    day: DayKey,
    fields: Pick<CanvasItem, "kind" | "source" | "body" | "style"> & Transform,
    commit?: (tx: Db) => Promise<void>,
  ): Promise<CanvasItem> {
    const ts = now();
    const item: CanvasItem = { ...fields, id: randomId(), day, entryId: null, z: await topZ(day), hidden: false, touched: false };
    await ctx.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO journal_canvas_items (id, day, entry_id, kind, source, body, style, x, y, w, h, rotation, font, z,
           hidden, touched, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
        [item.id, day, item.kind, item.source, item.body, JSON.stringify(item.style), item.x, item.y, item.w, item.h,
          item.rotation, item.font, item.z, ts, ts],
      );
      await commit?.(tx);
    });
    notify();
    return item;
  }

  /** A box of `w` x `h` centred on `at`, clamped onto the page. */
  const centred = (at: { x: number; y: number }, w: number, h: number, font: number | null): Transform =>
    clampItem({ x: at.x - w / 2, y: at.y - h / 2, w, h, rotation: 0, font });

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
        const variation = await readVariation();
        const plan = planReconcile({ entries, typeOf: lookupType, frames, items, photoAspect, variation });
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
    setTransform(id, t) {
      return serial(async () => {
        await itemById(id);
        const { x, y, w, h, rotation, font } = clampItem(t);
        await ctx.db.run(
          "UPDATE journal_canvas_items SET x = ?, y = ?, w = ?, h = ?, rotation = ?, font = ?, touched = 1, updated_at = ? WHERE id = ?",
          [x, y, w, h, rotation, font, now(), id],
        );
        notify();
      });
    },
    moveFrame(entryId, dx, dy) {
      return serial(async () => {
        const frame = await frameById(entryId);
        const moved = clampFrame({ ...frame, x: frame.x + dx, y: frame.y + dy });
        const ax = moved.x - frame.x;
        const ay = moved.y - frame.y;
        const { items } = await readRows(frame.day);
        const carried = carriedBy(frame, items);
        const ts = now();
        await ctx.db.transaction(async (tx) => {
          await tx.run("UPDATE journal_frames SET x = ?, y = ? WHERE entry_id = ?", [moved.x, moved.y, entryId]);
          for (const id of carried) {
            await tx.run("UPDATE journal_canvas_items SET x = x + ?, y = y + ?, updated_at = ? WHERE id = ?", [ax, ay, ts, id]);
          }
        });
        notify();
      });
    },
    resizeFrame(entryId, w, h) {
      return serial(async () => {
        const frame = await frameById(entryId);
        const r = clampFrame({ x: frame.x, y: frame.y, w, h });
        await ctx.db.run("UPDATE journal_frames SET x = ?, y = ?, w = ?, h = ?, sized = 1 WHERE entry_id = ?", [
          r.x,
          r.y,
          r.w,
          r.h,
          entryId,
        ]);
        notify();
      });
    },
    toFront(id) {
      return serial(() => setZ(id, "MAX", 1));
    },
    toBack(id) {
      return serial(() => setZ(id, "MIN", -1));
    },
    hide(id) {
      return serial(async () => {
        const item = await itemById(id);
        if (item.entryId === null) throw new CanvasInvalidError("A day item can't be hidden; delete it instead.");
        await ctx.db.run("UPDATE journal_canvas_items SET hidden = 1, updated_at = ? WHERE id = ?", [now(), id]);
        notify();
      });
    },
    showHidden(entryId) {
      return serial(async () => {
        await ctx.db.run("UPDATE journal_canvas_items SET hidden = 0, updated_at = ? WHERE entry_id = ? AND hidden = 1", [
          now(),
          entryId,
        ]);
        notify();
      });
    },
    addText(day, body, at, hand = true) {
      return serial(async () => {
        const text = trimmed(body);
        const h = estimateTextHeight(text, TEXT_W, FONT.dayNote, true, hand ? "hand" : "app");
        return insertDayItem(day, {
          kind: "text",
          source: null,
          body: text,
          style: { role: "note", tint: "sand", hand },
          ...centred(at, TEXT_W, h, FONT.dayNote),
        });
      });
    },
    editText(id, body, hand) {
      return serial(async () => {
        const item = await dayItem(id);
        if (item.kind !== "text") throw new CanvasInvalidError("Only a text note has text to edit.");
        const text = trimmed(body);
        if (hand === undefined) {
          await ctx.db.run("UPDATE journal_canvas_items SET body = ?, updated_at = ? WHERE id = ?", [text, now(), id]);
        } else {
          const style = JSON.stringify({ ...item.style, hand });
          await ctx.db.run("UPDATE journal_canvas_items SET body = ?, style = ?, updated_at = ? WHERE id = ?", [text, style, now(), id]);
        }
        notify();
      });
    },
    addPhoto(day, mediaId, at) {
      return serial(async () => {
        const info = await ctx.media.info(mediaId);
        if (!info) throw new CanvasInvalidError(`Photo "${mediaId}" not found.`);
        if (!(await ctx.media.isPending(mediaId))) throw new CanvasInvalidError(`Photo "${mediaId}" is already in use.`);
        const aspect = info.width > 0 && info.height > 0 ? info.width / info.height : DEFAULT_ASPECT;
        return insertDayItem(
          day,
          { kind: "photo_day", source: mediaId, body: null, style: { role: "photo", mat: true }, ...centred(at, PHOTO_W, PHOTO_W / aspect, null) },
          (tx) => ctx.media.commit(tx, [mediaId]),
        );
      });
    },
    addGif(day, mediaId, at) {
      return serial(async () => {
        const info = await ctx.media.info(mediaId);
        if (!info) throw new CanvasInvalidError(`GIF "${mediaId}" not found.`);
        if (!(await ctx.media.isPending(mediaId))) throw new CanvasInvalidError(`GIF "${mediaId}" is already in use.`);
        const aspect = info.width > 0 && info.height > 0 ? info.width / info.height : DEFAULT_ASPECT;
        return insertDayItem(
          day,
          { kind: "gif", source: mediaId, body: null, style: {}, ...centred(at, GIF_W, GIF_W / aspect, null) },
          (tx) => ctx.media.commit(tx, [mediaId]),
        );
      });
    },
    addSticker(day, s, at) {
      return serial(async () => {
        const emoji = s.emoji.trim();
        const label = s.label.trim();
        if (emoji === "") throw new CanvasInvalidError("A sticker needs an emoji.");
        if (label === "") throw new CanvasInvalidError("A sticker needs a name.");
        const on = await readVariation();
        const rotation = on ? (random() * 2 - 1) * STICKER_TILT : 0;
        const style: ItemStyle = s.tier ? { label, tier: s.tier } : { label };
        return insertDayItem(day, {
          kind: "sticker",
          source: s.source,
          body: emoji,
          style,
          ...centred(at, STICKER_SIZE, STICKER_SIZE, null),
          rotation,
        });
      });
    },
    addTape(day, color, at) {
      return serial(async () => {
        if (!TAPE_COLORS.includes(color)) throw new CanvasInvalidError(`Unknown tape colour "${color}".`);
        const on = await readVariation();
        const rotation = on ? (random() * 2 - 1) * TAPE_TILT : 0;
        return insertDayItem(day, {
          kind: "tape",
          source: null,
          body: null,
          style: { tape: color },
          ...centred(at, TAPE_W, TAPE_HEIGHT, null),
          rotation,
        });
      });
    },
    addDoodle(day, strokes) {
      return serial(async () => {
        const d = toDoodle(strokes);
        if (!d) return null;
        return insertDayItem(day, {
          kind: "doodle",
          source: null,
          body: JSON.stringify(d.body),
          style: {},
          ...clampItem({ ...d.box, rotation: 0, font: null }),
        });
      });
    },
    removeDayItem(id) {
      return serial(async () => {
        const item = await dayItem(id);
        await ctx.db.transaction(async (tx) => {
          await tx.run("DELETE FROM journal_canvas_items WHERE id = ?", [id]);
        });
        try {
          if ((item.kind === "photo_day" || item.kind === "gif") && item.source) await ctx.media.remove([item.source]);
        } catch (e) {
          console.warn("[Journal] could not remove a canvas photo or GIF", e);
        } finally {
          notify();
        }
      });
    },
    reportHeight(id, h) {
      return serial(async () => {
        const item = await itemById(id);
        if (!(h > 0) || !Number.isFinite(h)) throw new CanvasInvalidError(`A height must be positive, not ${h}.`);
        if (Math.abs(item.h - h) <= HEIGHT_EPS) return;
        await ctx.db.run("UPDATE journal_canvas_items SET h = ?, updated_at = ? WHERE id = ?", [h, now(), id]);
        notify();
      });
    },
    variation() {
      return serial(readVariation);
    },
    setVariation(on) {
      return serial(async () => {
        await ctx.settings.set(VARIATION_KEY, on ? "on" : "off");
        notify();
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
