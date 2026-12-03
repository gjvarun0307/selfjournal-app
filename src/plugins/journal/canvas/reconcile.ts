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

/**
 * Makes the canvas match the day's entries (spec §6.4, D5): a frame for each entry without one, stacked in
 * creation order; untouched frames re-arranged; touched frames only gain their new linked items at a free spot.
 * Day items (`entryId` null) are never part of the plan. Pure.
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
  const live = new Set(input.entries.map((e) => e.id));
  for (const f of input.frames) if (!live.has(f.entryId)) plan.deleteFrameIds.push(f.entryId);
  for (const i of input.items) if (i.entryId !== null && !live.has(i.entryId)) plan.deleteItemIds.push(i.id);

  const kept = input.items.filter((i) => i.entryId === null || live.has(i.entryId));
  /** Every frame's current rect by entry id, for placing new frames below them. */
  const frameRects = new Map<string, Rect>();
  for (const f of input.frames) if (live.has(f.entryId)) frameRects.set(f.entryId, f);

  const entries = [...input.entries].sort((a, b) => a.createdAt - b.createdAt);
  for (const entry of entries) {
    const type = input.typeOf(entry.typeId);
    const templateId = type?.templateId ?? "";

    const own: CanvasItem[] = [];
    for (const i of kept) {
      if (i.entryId !== entry.id) continue;
      if (i.kind === "photo" && !entry.photoIds.includes(i.source ?? "")) plan.deleteItemIds.push(i.id);
      else own.push(i);
    }
    const byKey = new Map(own.map((i) => [itemKey(i.kind, i.source), i]));
    const measured: Record<string, { w: number; h: number }> = {};
    for (const i of own) if (i.kind === "field" || i.kind === "links") measured[itemKey(i.kind, i.source)] = { w: i.w, h: i.h };

    const existing = input.frames.find((f) => f.entryId === entry.id);
    let frame: CanvasFrame;
    if (existing) {
      frame = existing;
    } else {
      const pos = newFramePosition([...frameRects.values()], kept);
      const height = arrange(templateId, {
        entry,
        type,
        frameW: NEW_FRAME_W,
        measured,
        photoAspect: input.photoAspect,
      }).height;
      frame = { entryId: entry.id, day: entry.day, x: pos.x, y: pos.y, w: NEW_FRAME_W, h: height, sized: false, createdAt: entry.createdAt };
      plan.insertFrames.push(frame);
    }
    const arranged = arrange(templateId, { entry, type, frameW: frame.w, measured, photoAspect: input.photoAspect });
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
    if (!own.some((i) => i.touched)) {
      for (const p of arranged.items) {
        const t = onPage(p, frame);
        const old = byKey.get(itemKey(p.kind, p.source));
        if (!old) plan.insertItems.push(newItem(p, t));
        else if (transformDiffers(old, t) || canonical(old.style) !== canonical(p.style)) {
          plan.updateItems.push({ id: old.id, t, style: p.style });
        }
      }
      if (!frame.sized) height = arranged.height;
    } else {
      const occupied = kept
        .filter((i) => !i.hidden && !plan.deleteItemIds.includes(i.id))
        .map(rotatedBounds)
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

    if (differs(height, frame.h)) {
      if (existing) {
        frame = { ...frame, h: height };
        plan.updateFrames.push(frame);
      } else {
        frame.h = height;
      }
    }
    frameRects.set(entry.id, frame);
  }
  return plan;
}
