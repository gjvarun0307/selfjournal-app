import type { ItemKind } from "./types";

/** Font sizes in page units (page width = 1). */
export const FONT = { title: 0.07, note: 0.042, tag: 0.038, rating: 0.05, links: 0.036, dayNote: 0.045 } as const;

/** Average glyph width as a fraction of the font size, per face. The hand 0.42 was measured once, on an emulator day note. */
const CHAR_WIDTH = { app: 0.52, hand: 0.42 } as const;
const LINE_HEIGHT = 1.35;
const SLIP_PADDING = 0.04;

/** Height of `text` wrapped to width `w` at `font`, in page units. A slip adds its paper padding. */
export function estimateTextHeight(text: string, w: number, font: number, slip: boolean, face: "app" | "hand" = "app"): number {
  const perLine = Math.max(1, Math.floor(w / (font * CHAR_WIDTH[face])));
  let lines = 0;
  for (const part of text.split("\n")) lines += Math.max(1, Math.ceil(part.length / perLine));
  return lines * font * LINE_HEIGHT + (slip ? SLIP_PADDING : 0);
}

export function itemKey(kind: ItemKind, source: string | null): string {
  return `${kind}:${source ?? ""}`;
}
