import type { EntryTypeDefinition } from "@/core/entry-types/types";
import type { JournalEntry } from "../journal-service";
import { freeSpot, newFramePosition, PAGE_MARGIN, rotatedBounds } from "./geometry";
import { arrange, type Placed } from "./templates";
import { itemKey } from "./text-size";
import type { CanvasFrame, CanvasItem, ItemStyle, Rect, Transform } from "./types";

export interface ReconcileInput {
  /** The day's entries. */
  entries: JournalEntry[];
  typeOf(id: string): EntryTypeDefinition | undefined;
  frames: CanvasFrame[];
  items: CanvasItem[];
  /** Media id to width / height. */
  photoAspect: Record<string, number>;
  /** D10: seeded layout variation (tilts, tape, corners). */
  variation: boolean;
}

export interface ReconcilePlan {
  insertFrames: CanvasFrame[];
  updateFrames: CanvasFrame[];
  insertItems: Omit<CanvasItem, "id" | "z">[];
  updateItems: { id: string; t: Transform; style: ItemStyle }[];
  deleteItemIds: string[];
  deleteFrameIds: string[];
}

/** D5: a stored value is rewritten only when it differs by more than this. */
const EPS = 0.001;
const NEW_FRAME_W = 1 - 2 * PAGE_MARGIN;

const differs = (a: number, b: number) => Math.abs(a - b) > EPS;

function transformDiffers(a: Transform, b: Transform): boolean {
  if (differs(a.x, b.x) || differs(a.y, b.y) || differs(a.w, b.w) || differs(a.h, b.h)) return true;
  if (differs(a.rotation, b.rotation)) return true;
  if (a.font === null || b.font === null) return a.font !== b.font;
  return differs(a.font, b.font);
}

function canonical(s: ItemStyle): string {
  const rec = s as Record<string, unknown>;
  return JSON.stringify(
    Object.keys(rec)
      .filter((k) => rec[k] !== undefined)
      .sort()
      .map((k) => [k, rec[k]]),
  );
}

const onPage = (p: Placed, frame: Rect): Transform => ({
  x: frame.x + p.x,
  y: frame.y + p.y,
  w: p.w,
  h: p.h,
  rotation: p.rotation,
  font: p.font,
});

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Tolerance for "at or below" a frame's old bottom (R6). */
const TINY = 1e-9;

/**
 * Makes the canvas match the day's entries (spec §6.4, D5): a frame for each entry without one, stacked in
 * creation order; untouched frames re-arranged; touched frames only gain their new linked items at a free spot.
 * When a frame grows, everything below its old bottom moves down by the growth (R6). Day items (`entryId` null)
 * are never re-arranged, only moved down with the rest of the page. Pure.
 */
export function planReconcile(input: ReconcileInput): ReconcilePlan {
  const plan: ReconcilePlan = {
    insertFrames: [],
    updateFrames: [],
    insertItems: [],
    updateItems: [],
    deleteItemIds: [],
    deleteFrameIds: [],
  };
  const deleted = new Set<string>();
  const drop = (id: string) => {
    deleted.add(id);
    plan.deleteItemIds.push(id);
  };
  const entries = [...input.entries].sort((a, b) => a.createdAt - b.createdAt);
  const entryById = new Map(entries.map((e) => [e.id, e]));
  for (const f of input.frames) if (!entryById.has(f.entryId)) plan.deleteFrameIds.push(f.entryId);
  for (const i of input.items) if (i.entryId !== null && !entryById.has(i.entryId)) drop(i.id);
  /** Each entry's linked items that stay (a photo no longer on the entry goes). */
  const own = new Map<string, CanvasItem[]>(entries.map((e) => [e.id, []]));
  for (const i of input.items) {
    if (i.entryId === null || deleted.has(i.id)) continue;
    if (i.kind === "photo" && !entryById.get(i.entryId)!.photoIds.includes(i.source ?? "")) drop(i.id);
    else own.get(i.entryId)!.push(i);
  }
  const kept = input.items.filter((i) => !deleted.has(i.id));

  /** Where each kept item ends up, by id. */
  const current = new Map<string, Transform>(
    kept.map((i) => [i.id, { x: i.x, y: i.y, w: i.w, h: i.h, rotation: i.rotation, font: i.font }]),
  );
  const styles = new Map<string, ItemStyle>();
  /** Items laid out against their frame in this pass (untouched frames): they move only with that frame. */
  const owned = new Set<string>();
  /** Every live frame as it now stands, by entry id. */
  const frames = new Map<string, CanvasFrame>();
  const growths: { entryId: string; oldH: number; d: number; y: number }[] = [];

  const arrangeAt = (entry: JournalEntry, frameW: number) => {
    const type = input.typeOf(entry.typeId);
    const measured: Record<string, { w: number; h: number }> = {};
    for (const i of own.get(entry.id)!) {
      if (i.kind === "field" || i.kind === "links") measured[itemKey(i.kind, i.source)] = { w: i.w, h: i.h };
    }
    return arrange(type?.templateId ?? "", {
      entry,
      type,
      frameW,
      measured,
      photoAspect: input.photoAspect,
      variation: input.variation,
    });
  };

  /** Lays the entry's linked items out in `frame` and returns the frame's height. */
  function place(entry: JournalEntry, frame: CanvasFrame, arranged: ReturnType<typeof arrange>): number {
    const mine = own.get(entry.id)!;
    const byKey = new Map(mine.map((i) => [itemKey(i.kind, i.source), i]));
    const newItem = (p: Placed, t: Transform): Omit<CanvasItem, "id" | "z"> => ({
      day: entry.day,
      entryId: entry.id,
      kind: p.kind,
      source: p.source,
      body: null,
      style: p.style,
      ...t,
      hidden: false,
      touched: false,
    });

    let height = frame.h;
    if (!mine.some((i) => i.touched)) {
      for (const i of mine) owned.add(i.id);
      for (const p of arranged.items) {
        const t = onPage(p, frame);
        const old = byKey.get(itemKey(p.kind, p.source));
        if (!old) plan.insertItems.push(newItem(p, t));
        else {
          current.set(old.id, t);
          styles.set(old.id, p.style);
        }
      }
      if (!frame.sized) height = arranged.height;
    } else {
      const occupied = kept
        .filter((i) => !i.hidden)
        .map((i) => rotatedBounds(current.get(i.id)!))
        .filter((b) => overlaps(b, frame));
      for (const p of arranged.items) {
        if (byKey.has(itemKey(p.kind, p.source))) continue;
        const size = rotatedBounds({ x: 0, y: 0, w: p.w, h: p.h, rotation: p.rotation, font: p.font });
        const spot = freeSpot({ ...frame, h: height }, occupied, { w: size.w, h: size.h });
        plan.insertItems.push(newItem(p, { x: spot.x - size.x, y: spot.y - size.y, w: p.w, h: p.h, rotation: p.rotation, font: p.font }));
        occupied.push({ x: spot.x, y: spot.y, w: size.w, h: size.h });
        const need = spot.y + size.h + PAGE_MARGIN - frame.y;
        if (!frame.sized && need > height) height = need;
      }
    }
    return height;
  }

  // 1. Frames that exist: re-arrange or add new items where they stand.
  for (const entry of entries) {
    const frame = input.frames.find((f) => f.entryId === entry.id);
    if (!frame) continue;
    const height = place(entry, frame, arrangeAt(entry, frame.w));
    if (!differs(height, frame.h)) {
      frames.set(entry.id, frame);
      continue;
    }
    frames.set(entry.id, { ...frame, h: height });
    if (height > frame.h) growths.push({ entryId: entry.id, oldH: frame.h, d: height - frame.h, y: frame.y });
  }

  // 2. R6: top to bottom, each growth moves down what lies at or below the frame's old bottom.
  growths.sort((a, b) => a.y - b.y);
  for (const g of growths) {
    const bottom = frames.get(g.entryId)!.y + g.oldH;
    const moved = new Set<string>();
    for (const [id, f] of frames) {
      if (id === g.entryId || f.y < bottom - TINY) continue;
      frames.set(id, { ...f, y: f.y + g.d });
      moved.add(id);
    }
    const follows = (id: string, entryId: string | null, y: number) =>
      owned.has(id) ? entryId !== g.entryId && moved.has(entryId!) : y >= bottom - TINY;
    for (const i of kept) {
      const t = current.get(i.id)!;
      if (follows(i.id, i.entryId, t.y)) current.set(i.id, { ...t, y: t.y + g.d });
    }
    plan.insertItems = plan.insertItems.map((i) =>
      i.entryId !== g.entryId && moved.has(i.entryId!) ? { ...i, y: i.y + g.d } : i,
    );
  }

  // 3. New frames, in creation order, below everything as it now stands.
  for (const entry of entries) {
    if (frames.has(entry.id)) continue;
    const pos = newFramePosition([...frames.values()], [...current.values()]);
    const arranged = arrangeAt(entry, NEW_FRAME_W);
    const frame: CanvasFrame = {
      entryId: entry.id,
      day: entry.day,
      x: pos.x,
      y: pos.y,
      w: NEW_FRAME_W,
      h: arranged.height,
      sized: false,
      createdAt: entry.createdAt,
    };
    frame.h = place(entry, frame, arranged);
    plan.insertFrames.push(frame);
    frames.set(entry.id, frame);
  }

  for (const f of input.frames) {
    const now = frames.get(f.entryId);
    if (now && now !== f) plan.updateFrames.push(now);
  }
  for (const i of kept) {
    const t = current.get(i.id)!;
    const style = styles.get(i.id) ?? i.style;
    if (transformDiffers(i, t) || canonical(i.style) !== canonical(style)) plan.updateItems.push({ id: i.id, t, style });
  }
  return plan;
}
