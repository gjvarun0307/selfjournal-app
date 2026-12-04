import type { EntryTypeDefinition } from "@/core/entry-types/types";
import type { JournalEntry } from "../journal-service";
import { TAPE_COLORS } from "@/theme/tokens";
import { PAGE_MARGIN, rotatedBounds } from "./geometry";
import { seededRandom } from "./rng";
import { estimateTextHeight, FONT, itemKey } from "./text-size";
import type { ItemKind, ItemStyle } from "./types";

export interface Placed {
  kind: "field" | "photo" | "links";
  /** Field key, media id, or "" for links. */
  source: string;
  /** Relative to the frame's top-left. */
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  font: number | null;
  style: ItemStyle;
}

export interface ArrangeInput {
  entry: JournalEntry;
  type: EntryTypeDefinition | undefined;
  frameW: number;
  /** By `itemKey`: sizes measured on screen, which replace the estimates (same width). */
  measured: Record<string, { w: number; h: number }>;
  /** Media id to width / height. */
  photoAspect: Record<string, number>;
  /** D10: seeded tilts, and tape and corners for types that declare `canvas.corners`. Default false. */
  variation?: boolean;
}

const MIN_HEIGHT = 0.25;
const GAP = 0.03;
const DEFAULT_ASPECT = 4 / 3;
/** D6: a measured height counts only at the width it was measured at. */
function sameWidth(m: { w: number; h: number } | undefined, w: number): m is { w: number; h: number } {
  return m !== undefined && Math.abs(m.w - w) < 0.001;
}

const PHOTO_TILTS = [-3, 2, -2, 3, -1, 2.5];
const SLIP_TILTS = [-1.5, 1.5];

type Role = "title" | "rating" | "tag" | "note";
interface FieldItem {
  key: string;
  role: Role;
  text: string;
}

/** The non-empty fields that become items, in the type's field order (raw key order without a type). */
function fieldItems(entry: JournalEntry, type: EntryTypeDefinition | undefined): FieldItem[] {
  const out: FieldItem[] = [];
  const defs = type
    ? type.fields.map((f) => ({ key: f.key, kind: f.kind as string }))
    : Object.keys(entry.fields).map((key) => ({
        key,
        kind: typeof entry.fields[key] === "number" ? "number" : "longText",
      }));
  for (const { key, kind } of defs) {
    const v = entry.fields[key];
    if (kind === "text" || kind === "longText") {
      if (typeof v !== "string" || v.trim() === "") continue;
      out.push({ key, role: type?.titleField === key ? "title" : "note", text: v });
    } else if (kind === "number") {
      if (typeof v !== "number" || v === 0) continue;
      out.push({ key, role: "tag", text: String(v) });
    } else if (kind === "rating") {
      if (typeof v !== "number" || v <= 0) continue;
      out.push({ key, role: "rating", text: String(v) });
    }
  }
  return out;
}

/** What should exist on the canvas for an entry. */
export function linkedSources(
  entry: JournalEntry,
  type: EntryTypeDefinition | undefined,
): { kind: ItemKind; source: string }[] {
  const out: { kind: ItemKind; source: string }[] = fieldItems(entry, type).map((f) => ({
    kind: "field",
    source: f.key,
  }));
  for (const id of entry.photoIds) out.push({ kind: "photo", source: id });
  if (entry.links.length > 0) out.push({ kind: "links", source: "" });
  return out;
}

export function arrange(templateId: string, input: ArrangeInput): { height: number; items: Placed[] } {
  const { entry, type, frameW, measured, photoAspect, variation = false } = input;
  const rng = variation ? seededRandom(entry.id) : null;
  const corners = type?.canvas?.corners;
  const x0 = PAGE_MARGIN;
  const inner = Math.max(0.1, frameW - 2 * PAGE_MARGIN);
  const items: Placed[] = [];
  const fields = fieldItems(entry, type);
  const titles = fields.filter((f) => f.role === "title");
  const ratings = fields.filter((f) => f.role === "rating");
  const tags = fields.filter((f) => f.role === "tag");
  const notes = fields.filter((f) => f.role === "note");
  const photos = entry.photoIds;
  const wideNote = templateId === "day" || templateId === "feelings";
  const tint = type?.card.tint;
  let noteCount = 0;
  let photoCount = 0;
  let noteCornerDrawn = false;

  const photoH = (id: string, w: number) => w / (photoAspect[id] || DEFAULT_ASPECT);

  /** Place a field; returns its bottom (unrotated). */
  function field(f: FieldItem, x: number, y: number, w: number): number {
    let font: number;
    let style: ItemStyle;
    let h: number;
    let rotation = 0;
    if (f.role === "title") {
      font = FONT.title;
      style = { role: "title" };
      if (rng && corners && rng() < 0.5) style = { role: "title", corner: corners[Math.floor(rng() * corners.length)] };
      h = estimateTextHeight(f.text, w, font, false);
    } else if (f.role === "rating") {
      font = FONT.rating;
      style = { role: "rating" };
      h = font * 1.35 + 0.03;
    } else if (f.role === "tag") {
      font = FONT.tag;
      style = { role: "tag" };
      h = estimateTextHeight(f.text, w, font, true);
    } else {
      font = wideNote ? FONT.dayNote : FONT.note;
      style = tint ? { role: "note", tint } : { role: "note" };
      h = estimateTextHeight(f.text, w, font, true, "hand");
      rotation = rng ? (rng() * 2 - 1) * 2 : SLIP_TILTS[noteCount++ % SLIP_TILTS.length];
      // No title item: the frame's one corner sticker goes on the first note slip (drawn right after its tilt).
      if (rng && corners && titles.length === 0 && !noteCornerDrawn) {
        noteCornerDrawn = true;
        if (rng() < 0.5) style = { ...style, corner: corners[Math.floor(rng() * corners.length)] };
      }
    }
    const m = measured[itemKey("field", f.key)];
    if (sameWidth(m, w)) h = m.h;
    items.push({ kind: "field", source: f.key, x, y, w, h, rotation, font, style });
    return y + h;
  }

  function photo(id: string, x: number, y: number, w: number): number {
    const h = photoH(id, w);
    let rotation: number;
    let style: ItemStyle = { role: "photo", mat: true };
    if (rng) {
      rotation = (rng() * 2 - 1) * 4;
      if (corners && rng() < 0.5) style = { role: "photo", mat: true, tape: TAPE_COLORS[Math.floor(rng() * TAPE_COLORS.length)] };
    } else rotation = PHOTO_TILTS[photoCount++ % PHOTO_TILTS.length];
    items.push({ kind: "photo", source: id, x, y, w, h, rotation, font: null, style });
    return y + h;
  }

  /** Rows of up to `perRow` photos; returns the bottom. */
  function photoRows(ids: string[], y: number, perRow: number): number {
    let bottom = y;
    for (let i = 0; i < ids.length; i += perRow) {
      const row = ids.slice(i, i + perRow);
      const w = (inner - GAP * (perRow - 1)) / perRow;
      let rowBottom = bottom;
      row.forEach((id, j) => {
        rowBottom = Math.max(rowBottom, photo(id, x0 + j * (w + GAP), bottom, w));
      });
      bottom = rowBottom + GAP;
    }
    return ids.length ? bottom - GAP : y;
  }

  function links(y: number): number {
    if (entry.links.length === 0) return y;
    const text = entry.links.map((l) => `${l.emoji} ${l.label}`).join("  ");
    let h = estimateTextHeight(text, inner, FONT.links, true);
    const m = measured[itemKey("links", "")];
    if (sameWidth(m, inner)) h = m.h;
    items.push({ kind: "links", source: "", x: x0, y, w: inner, h, rotation: 0, font: FONT.links, style: { role: "links" } });
    return y + h;
  }

  /** Fields of `list` stacked at full width from `y`; returns the next y (after a gap), or `y` if empty. */
  function stack(list: FieldItem[], y: number, x = x0, w = inner): number {
    let cur = y;
    for (const f of list) cur = field(f, x, cur, w) + GAP;
    return list.length ? cur : y;
  }

  let y = PAGE_MARGIN;
  const rest = (from: number, order: FieldItem[][]) => order.reduce((cur, l) => stack(l, cur), from);

  switch (templateId) {
    case "game": {
      y = stack(titles, y);
      const left = photos[0];
      const leftW = left ? inner * 0.55 : 0;
      const colX = left ? x0 + leftW + GAP : x0;
      const colW = left ? inner - leftW - GAP : inner;
      const leftBottom = left ? photo(left, x0, y, leftW) : y;
      let col = y;
      for (const f of ratings) col = field(f, colX, col, Math.min(colW, 0.3)) + GAP;
      for (const f of tags) col = field(f, colX, col, Math.min(colW, 0.25)) + GAP;
      y = Math.max(leftBottom, col - (col > y ? GAP : 0)) + GAP;
      y = stack(notes, y);
      y = photoRows(photos.slice(1), y, 3) + GAP;
      links(y);
      break;
    }
    case "cooked": {
      y = stack(titles, y);
      if (photos[0]) {
        const w = inner * 0.8;
        y = photo(photos[0], x0 + (inner - w) / 2, y, w) + GAP;
      }
      y = rest(y, [ratings, tags, notes]);
      y = photoRows(photos.slice(1), y, 3) + GAP;
      links(y);
      break;
    }
    case "outing": {
      let bottom = y;
      const w = inner * 0.55;
      photos.forEach((id, i) => {
        bottom = Math.max(bottom, photo(id, x0 + (i % 2) * (inner - w), y + i * 0.14, w));
      });
      y = photos.length ? bottom + GAP : y;
      y = rest(y, [titles, ratings, tags, notes]);
      links(y);
      break;
    }
    case "day":
    case "feelings": {
      y = rest(y, [notes, titles, ratings, tags]);
      y = photoRows(photos, y, 3) + GAP;
      links(y);
      break;
    }
    case "win": {
      y = links(y);
      y = y > PAGE_MARGIN ? y + GAP : y;
      y = rest(y, [titles, ratings, tags, notes]);
      photoRows(photos, y, 2);
      break;
    }
    case "note":
    case "slip": {
      y = rest(y, [titles, notes, ratings, tags]);
      y = photoRows(photos, y, 2) + GAP;
      links(y);
      break;
    }
    default: {
      y = stack(titles, y);
      for (const f of fields) if (f.role !== "title") y = stack([f], y);
      y = photoRows(photos, y, 2) + GAP;
      links(y);
    }
  }

  let bottom = 0;
  for (const p of items) {
    const b = rotatedBounds({ x: p.x, y: p.y, w: p.w, h: p.h, rotation: p.rotation, font: p.font });
    bottom = Math.max(bottom, b.y + b.h);
  }
  return { height: Math.max(MIN_HEIGHT, bottom + PAGE_MARGIN), items };
}
