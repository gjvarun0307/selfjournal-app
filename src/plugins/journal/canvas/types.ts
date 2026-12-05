import type { DayKey } from "@/core/days/days";
import type { CardTint } from "@/core/entry-types/types";
import type { Tier } from "@/core/rewards/types";
import type { TapeColor } from "@/theme/tokens";
import type { JournalEntry } from "../journal-service";

/** A washi strip's default height, and the strip over a variation photo, in page units. */
export const TAPE_HEIGHT = 0.065;

export type ItemKind = "field" | "photo" | "links" | "text" | "photo_day" | "sticker" | "tape" | "doodle" | "gif";

/** Page units: page width = 1. `x`/`y` is the top-left of the unrotated box. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Transform extends Rect {
  /** Degrees about the centre. */
  rotation: number;
  /** Font size in page units, or null. */
  font: number | null;
}

export interface ItemStyle {
  role?: "title" | "note" | "tag" | "rating" | "links" | "photo";
  tint?: CardTint;
  mat?: boolean;
  /** A sticker's name (TalkBack). */
  label?: string;
  /** An achievement sticker's tier. */
  tier?: Tier;
  tape?: TapeColor;
  hand?: boolean;
  corner?: string;
}

/** What the sticker tray hands the service. `source` is an achievement id, or null for a pack sticker. */
export interface StickerChoice {
  emoji: string;
  label: string;
  source: string | null;
  tier?: Tier;
}

export interface CanvasItem extends Transform {
  id: string;
  day: DayKey;
  entryId: string | null;
  kind: ItemKind;
  source: string | null;
  body: string | null;
  style: ItemStyle;
  z: number;
  hidden: boolean;
  touched: boolean;
}

export interface CanvasFrame extends Rect {
  entryId: string;
  day: DayKey;
  sized: boolean;
  /** The entry's `createdAt` (not when the frame was made): frames are listed in this order. */
  createdAt: number;
}

export type JournalView = "cards" | "canvas";

export interface CanvasDay {
  day: DayKey;
  frames: CanvasFrame[];
  /** z ascending, hidden included. */
  items: CanvasItem[];
  entries: Record<string, JournalEntry>;
  height: number;
}
