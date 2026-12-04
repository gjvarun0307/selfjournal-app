import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { tokens } from "@/theme/tokens";
import type { CanvasItem } from "../types";
import { GifView, StickerView, TapeView } from "./decor-views";

let mockReduced = false;
jest.mock("react-native-reanimated", () => ({ useReducedMotion: () => mockReduced }));
const mockSizes: string[] = [];
jest.mock("@/core/media/media-image", () => ({
  MediaImage: ({ id, size }: { id: string; size: string }) => {
    mockSizes.push(`${id}:${size}`);
    return null;
  },
}));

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

describe("GifView", () => {
  const gif = { ...row({}), id: "g1", kind: "gif" as const, source: "m1", body: null };
  beforeEach(() => {
    mockReduced = false;
    mockSizes.length = 0;
  });

  it("GifView loads full when animating", async () => {
    await render(<GifView item={gif} widthPx={400} animate />);
    expect(mockSizes).toEqual(["m1:full"]);
  });

  it("GifView loads thumb when reduce motion is on", async () => {
    mockReduced = true;
    await render(<GifView item={gif} widthPx={400} animate />);
    expect(mockSizes).toEqual(["m1:thumb"]);
  });

  it("GifView loads thumb when not animate", async () => {
    await render(<GifView item={gif} widthPx={400} animate={false} />);
    expect(mockSizes).toEqual(["m1:thumb"]);
  });
});
