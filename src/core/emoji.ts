// Hermes (RN 0.88 / SDK 58) has no Intl.Segmenter, but its regex engine supports
// \p{Extended_Pictographic}, so one emoji grapheme is matched explicitly:
// - a keycap: 0-9, # or *, an optional VS16, then U+20E3;
// - a flag: two regional indicators;
// - a pictograph with optional VS16 / skin tone / tag characters (subdivision flags),
//   joined to more of the same by ZWJ.
const EMOJI =
  /[0-9#*]️?⃣|[\u{1F1E6}-\u{1F1FF}]{2}|\p{Extended_Pictographic}[️\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]*(?:‍\p{Extended_Pictographic}[️\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]*)*/gu;

/** The last emoji grapheme in `text` (ZWJ sequences, skin tones, flags and keycaps stay whole), or null. */
export function lastEmoji(text: string): string | null {
  let last: string | null = null;
  for (const m of text.matchAll(EMOJI)) last = m[0];
  return last;
}
