import type { Rect, Transform } from "./types";

export const PAGE_MARGIN = 0.04;
export const FRAME_GAP = 0.06;

export const MIN_ITEM_W = 0.08;
const MAX_ITEM_W = 1.2;
const MIN_FRAME_W = 0.3;
const MIN_FRAME_H = 0.15;
const SCAN_STEP = 0.02;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Bounding box of the item after rotating it about its centre. */
export function rotatedBounds(t: Transform): Rect {
  if (t.rotation % 360 === 0) return { x: t.x, y: t.y, w: t.w, h: t.h };
  const a = (t.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(a));
  const sin = Math.abs(Math.sin(a));
  const w = t.w * cos + t.h * sin;
  const h = t.w * sin + t.h * cos;
  const cx = t.x + t.w / 2;
  const cy = t.y + t.h / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** The topmost shown item whose rotated bounds hold the point (page units), if any. */
export function itemAt<T extends Transform & { z: number; hidden: boolean }>(
  items: T[],
  p: { x: number; y: number },
): T | undefined {
  let top: T | undefined;
  for (const i of items) {
    if (i.hidden || (top && top.z >= i.z)) continue;
    const b = rotatedBounds(i);
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) top = i;
  }
  return top;
}

export function fullyInside(t: Transform, r: Rect): boolean {
  const b = rotatedBounds(t);
  const e = 1e-9;
  return (
    b.x >= r.x - e && b.y >= r.y - e && b.x + b.w <= r.x + r.w + e && b.y + b.h <= r.y + r.h + e
  );
}

/** True when the two rects share some area (touching edges don't count). */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w - 1e-9 && a.x + a.w > b.x + 1e-9 && a.y < b.y + b.h - 1e-9 && a.y + a.h > b.y + 1e-9;
}

/** True when the item's rotated bounds share some area with the rect. */
export function overlaps(t: Transform, r: Rect): boolean {
  return rectsOverlap(rotatedBounds(t), r);
}

function normaliseRotation(deg: number): number {
  let r = deg % 360;
  if (r > 180) r -= 360;
  if (r <= -180) r += 360;
  return r === 0 ? 0 : r; // never -0
}

export function clampItem(t: Transform): Transform {
  const cx = t.x + t.w / 2;
  const cy = t.y + t.h / 2;
  const w = clamp(t.w, MIN_ITEM_W, MAX_ITEM_W);
  const k = t.w === 0 ? 1 : w / t.w;
  const h = t.h * k;
  const font = t.font === null ? null : t.font * k;
  const centreX = clamp(cx, 0, 1);
  return {
    x: centreX - w / 2,
    y: Math.max(0, cy - h / 2),
    w,
    h,
    rotation: normaliseRotation(t.rotation),
    font,
  };
}

export function clampFrame(r: Rect): Rect {
  const w = clamp(r.w, MIN_FRAME_W, 1);
  return {
    x: clamp(r.x, 0, 1 - w),
    y: Math.max(0, r.y),
    w,
    h: Math.max(MIN_FRAME_H, r.h),
  };
}

export function applyPinch(t: Transform, scale: number): Transform {
  const cx = t.x + t.w / 2;
  const cy = t.y + t.h / 2;
  const w = t.w * scale;
  const h = t.h * scale;
  return clampItem({
    ...t,
    x: cx - w / 2,
    y: cy - h / 2,
    w,
    h,
    font: t.font === null ? null : t.font * scale,
  });
}

export function contentBottom(frames: Rect[], items: Transform[]): number {
  let bottom = 0;
  for (const f of frames) bottom = Math.max(bottom, f.y + f.h);
  for (const i of items) {
    const b = rotatedBounds(i);
    bottom = Math.max(bottom, b.y + b.h);
  }
  return bottom;
}

export function newFramePosition(frames: Rect[], items: Transform[]): { x: number; y: number } {
  if (frames.length === 0 && items.length === 0) return { x: PAGE_MARGIN, y: PAGE_MARGIN };
  return { x: PAGE_MARGIN, y: contentBottom(frames, items) + FRAME_GAP };
}

/** First spot (row by row) inside the frame where `size` overlaps nothing occupied. */
export function freeSpot(
  frame: Rect,
  occupied: Rect[],
  size: { w: number; h: number },
): { x: number; y: number } {
  const minX = frame.x + PAGE_MARGIN;
  const minY = frame.y + PAGE_MARGIN;
  const maxX = frame.x + frame.w - PAGE_MARGIN - size.w;
  const maxY = frame.y + frame.h - PAGE_MARGIN - size.h;
  for (let y = minY; y <= maxY + 1e-9; y += SCAN_STEP) {
    for (let x = minX; x <= maxX + 1e-9; x += SCAN_STEP) {
      const rect = { x, y, w: size.w, h: size.h };
      if (!occupied.some((o) => rectsOverlap(rect, o))) return { x, y };
    }
  }
  let maxBottom = minY;
  for (const o of occupied) maxBottom = Math.max(maxBottom, o.y + o.h);
  return { x: minX, y: maxBottom + SCAN_STEP };
}

export function pageHeight(bottom: number, viewportUnits: number): number {
  return Math.max(bottom + viewportUnits / 2, viewportUnits);
}
