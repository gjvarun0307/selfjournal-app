import { PEN_COLORS, type PenColor } from "@/theme/tokens";
import { MIN_ITEM_W } from "./geometry";
import type { Rect } from "./types";

/** A stroke as drawn: page coordinates, width in page units. */
export interface DrawnStroke {
  pen: PenColor;
  width: number;
  pts: number[];
}
/** A stored doodle: points 0–1 of the item box, size relative to the box width. */
export interface DoodleBody {
  v: 1;
  strokes: { pen: PenColor; size: number; pts: number[] }[];
}

export const PEN_SIZES: readonly number[] = [0.006, 0.012, 0.024];
export const DOODLE_TOLERANCE = 0.002;
export const MAX_DOODLE_POINTS = 4000;

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Ramer–Douglas–Peucker on flat x,y pairs; keeps both ends. */
export function thin(pts: number[], tolerance: number): number[] {
  const n = pts.length / 2;
  if (n <= 2) return pts;
  const keep = new Array<boolean>(n).fill(false);
  keep[0] = keep[n - 1] = true;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1;
    let max = tolerance;
    for (let i = a + 1; i < b; i++) {
      const d = distToSegment(pts[2 * i], pts[2 * i + 1], pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1]);
      if (d > max) {
        max = d;
        far = i;
      }
    }
    if (far >= 0) {
      keep[far] = true;
      stack.push([a, far], [far, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[2 * i], pts[2 * i + 1]);
  return out;
}

export function toDoodle(strokes: DrawnStroke[]): { box: Rect; body: DoodleBody } | null {
  const kept: DrawnStroke[] = [];
  let budget = MAX_DOODLE_POINTS;
  for (const s of strokes) {
    if (budget <= 0) break;
    const pts = thin(s.pts.slice(0, s.pts.length - (s.pts.length % 2)), DOODLE_TOLERANCE).slice(0, budget * 2);
    if (pts.length === 0) continue;
    budget -= pts.length / 2;
    kept.push({ ...s, pts });
  }
  if (kept.length === 0) return null;
  const pad = Math.max(...kept.map((s) => s.width)) / 2;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of kept) {
    for (let i = 0; i < s.pts.length; i += 2) {
      minX = Math.min(minX, s.pts[i]);
      maxX = Math.max(maxX, s.pts[i]);
      minY = Math.min(minY, s.pts[i + 1]);
      maxY = Math.max(maxY, s.pts[i + 1]);
    }
  }
  // Widened about its centre to the canvas minimum, so clampItem never rescales a new doodle.
  const w = Math.max(maxX - minX + 2 * pad, MIN_ITEM_W);
  const box: Rect = { x: (minX + maxX) / 2 - w / 2, y: minY - pad, w, h: maxY - minY + 2 * pad };
  return {
    box,
    body: {
      v: 1,
      strokes: kept.map((s) => ({
        pen: s.pen,
        size: s.width / box.w,
        pts: s.pts.map((p, i) => (i % 2 === 0 ? (p - box.x) / box.w : (p - box.y) / box.h)),
      })),
    },
  };
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Never throws; null unless `v === 1` and every stroke is well-formed. */
export function parseDoodle(body: string | null): DoodleBody | null {
  if (!body) return null;
  try {
    const raw: unknown = JSON.parse(body);
    if (!raw || typeof raw !== "object") return null;
    const { v, strokes } = raw as { v?: unknown; strokes?: unknown };
    if (v !== 1 || !Array.isArray(strokes)) return null;
    const out: DoodleBody["strokes"] = [];
    let points = 0;
    for (const s of strokes) {
      if (!s || typeof s !== "object") return null;
      const { pen, size, pts } = s as { pen?: unknown; size?: unknown; pts?: unknown };
      if (typeof pen !== "string" || !PEN_COLORS.includes(pen as PenColor)) return null;
      if (!isNum(size) || size <= 0) return null;
      if (!Array.isArray(pts) || pts.length < 2 || pts.length % 2 !== 0 || !pts.every(isNum)) return null;
      // Rows can be corrupt or from a later version (backup/restore): cap what a body may draw.
      points += pts.length / 2;
      if (points > MAX_DOODLE_POINTS) return null;
      out.push({ pen: pen as PenColor, size, pts: pts as number[] });
    }
    return { v: 1, strokes: out };
  } catch {
    return null;
  }
}

const num = (n: number) => String(Math.round(n * 100) / 100);

/** SVG path through the points: quadratic curves via midpoints; one point is a dot (round caps). */
export function strokePath(pts: number[], wPx: number, hPx: number): string {
  const n = pts.length / 2;
  if (n === 0) return "";
  const X = (i: number) => pts[2 * i] * wPx;
  const Y = (i: number) => pts[2 * i + 1] * hPx;
  let d = `M ${num(X(0))} ${num(Y(0))}`;
  if (n === 1) return `${d} L ${num(X(0))} ${num(Y(0))}`;
  for (let i = 1; i < n - 1; i++) {
    d += ` Q ${num(X(i))} ${num(Y(i))} ${num((X(i) + X(i + 1)) / 2)} ${num((Y(i) + Y(i + 1)) / 2)}`;
  }
  return `${d} L ${num(X(n - 1))} ${num(Y(n - 1))}`;
}
