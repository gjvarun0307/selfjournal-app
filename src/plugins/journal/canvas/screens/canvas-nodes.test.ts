import type { CanvasItem } from "../types";
import { itemLabel } from "./canvas-nodes";

const sticker = (style: CanvasItem["style"]): CanvasItem => ({
  id: "s", day: "2026-05-10", entryId: null, kind: "sticker", source: null, body: "🌸", style,
  x: 0, y: 0, w: 0.18, h: 0.18, rotation: 0, font: null, z: 1, hidden: false, touched: false,
});
const label = (i: CanvasItem) => itemLabel(i, undefined, () => undefined, () => undefined);

describe("itemLabel", () => {
  it("names stickers", () => {
    expect(label(sticker({ label: "Cherry blossom" }))).toBe("Sticker, Cherry blossom");
    expect(label(sticker({ label: "First page", tier: "gold" }))).toBe("Sticker, First page (gold)");
  });
  it("gives the other new kinds fixed labels", () => {
    expect(label({ ...sticker({}), kind: "tape" })).toBe("Washi tape");
    expect(label({ ...sticker({}), kind: "doodle" })).toBe("Doodle");
    expect(label({ ...sticker({}), kind: "gif" })).toBe("GIF");
  });
});
