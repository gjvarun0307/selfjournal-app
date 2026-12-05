import type { DayKey } from "@/core/days/days";
import type { AppSettings } from "@/core/settings/app-settings";
import type { StickerDef } from "@/core/stickers/types";

/** A sticker's TalkBack label: "Sticker, <label>", with "(<tier>)" for an achievement. */
export function stickerLabel(label: string, tier?: string | null): string {
  return tier ? `Sticker, ${label} (${tier})` : `Sticker, ${label}`;
}

export interface PackSticker {
  emoji: string;
  label: string;
}

/** The built-in sticker pack: five groups of twelve. */
export const STICKER_PACK: { group: "Nature" | "Food" | "Fun" | "Feelings" | "Symbols"; stickers: PackSticker[] }[] = [
  {
    group: "Nature",
    stickers: [
      { emoji: "🌸", label: "Blossom" },
      { emoji: "🌻", label: "Sunflower" },
      { emoji: "🌿", label: "Herb" },
      { emoji: "🍀", label: "Clover" },
      { emoji: "🍂", label: "Fallen leaves" },
      { emoji: "🌵", label: "Cactus" },
      { emoji: "🌙", label: "Crescent moon" },
      { emoji: "☀️", label: "Sun" },
      { emoji: "⭐", label: "Star" },
      { emoji: "🌈", label: "Rainbow" },
      { emoji: "☁️", label: "Cloud" },
      { emoji: "🦋", label: "Butterfly" },
    ],
  },
  {
    group: "Food",
    stickers: [
      { emoji: "☕", label: "Hot drink" },
      { emoji: "🍵", label: "Tea" },
      { emoji: "🍎", label: "Apple" },
      { emoji: "🍓", label: "Strawberry" },
      { emoji: "🍋", label: "Lemon" },
      { emoji: "🥐", label: "Croissant" },
      { emoji: "🍞", label: "Bread" },
      { emoji: "🍪", label: "Cookie" },
      { emoji: "🍰", label: "Cake" },
      { emoji: "🍕", label: "Pizza" },
      { emoji: "🥑", label: "Avocado" },
      { emoji: "🍯", label: "Honey" },
    ],
  },
  {
    group: "Fun",
    stickers: [
      { emoji: "🎈", label: "Balloon" },
      { emoji: "🎉", label: "Party popper" },
      { emoji: "🎵", label: "Music note" },
      { emoji: "📚", label: "Books" },
      { emoji: "🎨", label: "Palette" },
      { emoji: "📷", label: "Camera" },
      { emoji: "🧸", label: "Teddy bear" },
      { emoji: "🎧", label: "Headphones" },
      { emoji: "🚲", label: "Bicycle" },
      { emoji: "✈️", label: "Aeroplane" },
      { emoji: "🏖️", label: "Beach" },
      { emoji: "🎁", label: "Gift" },
    ],
  },
  {
    group: "Feelings",
    stickers: [
      { emoji: "😊", label: "Smiling face" },
      { emoji: "😌", label: "Relieved face" },
      { emoji: "🥰", label: "Face with hearts" },
      { emoji: "😴", label: "Sleepy face" },
      { emoji: "🤔", label: "Thinking face" },
      { emoji: "😎", label: "Cool face" },
      { emoji: "🥹", label: "Moved face" },
      { emoji: "🤗", label: "Hugging face" },
      { emoji: "🙏", label: "Folded hands" },
      { emoji: "💪", label: "Strong arm" },
      { emoji: "🌧️", label: "Rainy day" },
      { emoji: "🫶", label: "Heart hands" },
    ],
  },
  {
    group: "Symbols",
    stickers: [
      { emoji: "❤️", label: "Heart" },
      { emoji: "💛", label: "Yellow heart" },
      { emoji: "💚", label: "Green heart" },
      { emoji: "💜", label: "Purple heart" },
      { emoji: "✨", label: "Sparkles" },
      { emoji: "🔥", label: "Flame" },
      { emoji: "💡", label: "Light bulb" },
      { emoji: "📌", label: "Pushpin" },
      { emoji: "✅", label: "Check mark" },
      { emoji: "🎯", label: "Target" },
      { emoji: "🏆", label: "Trophy" },
      { emoji: "🔖", label: "Bookmark" },
    ],
  },
];

/** Achievements earned on `day` come first; both lists keep the source's order. */
export function trayAchievements(defs: StickerDef[], day: DayKey): { thisDay: StickerDef[]; earlier: StickerDef[] } {
  return { thisDay: defs.filter((d) => d.day === day), earlier: defs.filter((d) => d.day !== day) };
}

const RECENT_KEY = "sticker.recent";
const MAX_RECENT = 8;

function parseRecent(raw: string | null): PackSticker[] {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(v)) return [];
    const out: PackSticker[] = [];
    for (const x of v) {
      if (x && typeof x === "object" && typeof (x as PackSticker).emoji === "string" && typeof (x as PackSticker).label === "string") {
        out.push({ emoji: (x as PackSticker).emoji, label: (x as PackSticker).label });
      }
    }
    return out.slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export async function readRecentStickers(settings: AppSettings): Promise<PackSticker[]> {
  return parseRecent(await settings.get(RECENT_KEY));
}

/** Puts `s` first in the recent pack stickers: no duplicate emoji, at most 8. */
export async function rememberSticker(settings: AppSettings, s: PackSticker): Promise<void> {
  const recent = await readRecentStickers(settings);
  const next = [{ emoji: s.emoji, label: s.label }, ...recent.filter((r) => r.emoji !== s.emoji)].slice(0, MAX_RECENT);
  await settings.set(RECENT_KEY, JSON.stringify(next));
}
