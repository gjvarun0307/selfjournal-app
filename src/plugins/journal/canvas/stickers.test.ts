import type { AppSettings } from "@/core/settings/app-settings";
import type { StickerDef } from "@/core/stickers/types";
import { readRecentStickers, rememberSticker, STICKER_PACK, stickerLabel, trayAchievements } from "./stickers";

describe("STICKER_PACK", () => {
  it("has 5 groups, 55-65 stickers, unique emoji, every label non-empty", () => {
    expect(STICKER_PACK).toHaveLength(5);
    const all = STICKER_PACK.flatMap((g) => g.stickers);
    expect(all.length).toBeGreaterThanOrEqual(55);
    expect(all.length).toBeLessThanOrEqual(65);
    expect(new Set(all.map((s) => s.emoji)).size).toBe(all.length);
    expect(all.every((s) => s.label.trim() !== "")).toBe(true);
  });
});

const def = (id: string, day?: string): StickerDef => ({ id, emoji: "🏅", label: id, day: day as StickerDef["day"] });

describe("trayAchievements", () => {
  it("puts this day's first, keeps source order", () => {
    const r = trayAchievements([def("a", "2026-05-09"), def("b", "2026-05-10"), def("c"), def("d", "2026-05-10")], "2026-05-10");
    expect(r.thisDay.map((d) => d.id)).toEqual(["b", "d"]);
    expect(r.earlier.map((d) => d.id)).toEqual(["a", "c"]);
  });
});

describe("recent stickers", () => {
  const make = async (): Promise<AppSettings> => {
    const m = new Map<string, string>();
    return {
      get: async (k) => m.get(k) ?? null,
      set: async (k, v) => void m.set(k, v),
      delete: async (k) => void m.delete(k),
      setMany: async () => undefined,
    };
  };
  const s = (n: number) => ({ emoji: `e${n}`, label: `l${n}` });

  it("dedupes, newest first, caps at 8", async () => {
    const settings = await make();
    for (let i = 0; i < 10; i++) await rememberSticker(settings, s(i));
    await rememberSticker(settings, s(5));
    const r = await readRecentStickers(settings);
    expect(r).toHaveLength(8);
    expect(r[0]).toEqual(s(5));
    expect(r.filter((x) => x.emoji === "e5")).toHaveLength(1);
  });

  it("survives bad JSON", async () => {
    const settings = await make();
    await settings.set("sticker.recent", "{nope");
    expect(await readRecentStickers(settings)).toEqual([]);
    await settings.set("sticker.recent", JSON.stringify([1, { emoji: "x" }, { emoji: "a", label: "b" }]));
    expect(await readRecentStickers(settings)).toEqual([{ emoji: "a", label: "b" }]);
    await rememberSticker(settings, s(1));
    expect(await readRecentStickers(settings)).toEqual([s(1), { emoji: "a", label: "b" }]);
  });
});

describe("stickerLabel", () => {
  it("names a pack sticker by its label and an achievement with its tier", () => {
    expect(stickerLabel("Blossom")).toBe("Sticker, Blossom");
    expect(stickerLabel("First entry", "gold")).toBe("Sticker, First entry (gold)");
  });
});
