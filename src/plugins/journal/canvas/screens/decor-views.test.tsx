import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { tokens } from "@/theme/tokens";
import type { CanvasItem } from "../types";
import { StickerView, TapeView } from "./decor-views";

const row = (style: CanvasItem["style"]): CanvasItem => ({
  id: "s1",
  day: "2026-05-10",
  entryId: null,
  kind: "sticker",
  source: "journal.first",
  body: "📖",
  style,
  x: 0.4,
  y: 0.4,
  w: 0.18,
  h: 0.18,
  rotation: 3,
  font: null,
  z: 1,
  hidden: false,
  touched: false,
});

describe("StickerView", () => {
  it("sticker renders from its row alone", async () => {
    await render(<StickerView item={row({ label: "First page", tier: "gold" })} widthPx={400} />);
    expect(screen.getByText("📖")).toBeTruthy();
    const ring = StyleSheet.flatten(screen.getByTestId("sticker-ring-s1").props.style);
    expect(ring.borderColor).toBe(tokens.light.tiers.gold);
  });

  it("a pack sticker has no ring", async () => {
    await render(<StickerView item={row({ label: "Cherry blossom" })} widthPx={400} />);
    expect(screen.queryByTestId("sticker-ring-s1")).toBeNull();
  });
});

describe("TapeView", () => {
  it("tape renders from its row alone, tilted", async () => {
    const tape: CanvasItem = { ...row({ tape: "sage" }), id: "t1", kind: "tape", body: null, source: null, w: 0.36, h: 0.065, rotation: -7 };
    await render(<TapeView item={tape} widthPx={400} />);
    const box = StyleSheet.flatten(screen.getByTestId("canvas-item-t1").props.style);
    expect(box.width).toBeCloseTo(144, 6);
    expect(box.transform).toEqual([{ rotate: "-7deg" }]);
  });
});
