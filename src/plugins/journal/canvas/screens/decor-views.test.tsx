import { render, screen } from "@testing-library/react-native";
import { processColor, StyleSheet } from "react-native";

import { tokens } from "@/theme/tokens";
import type { CanvasItem } from "../types";
import { itemLabel } from "./canvas-nodes";
import { DoodleView, GifView, StickerView, TapeStrip, TapeView } from "./decor-views";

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
    expect(screen.getAllByText("📖").length).toBeGreaterThan(0);
    const ring = StyleSheet.flatten(screen.getByTestId("sticker-ring-s1").props.style);
    expect(ring.borderColor).toBe(tokens.light.tiers.gold);
  });

  it("the die-cut: white edge layers under the glyph and a soft shadow beneath them", async () => {
    await render(<StickerView item={row({ label: "Cherry blossom" })} widthPx={400} />);
    const edges = screen.getAllByTestId("sticker-edge-s1").map((t) => StyleSheet.flatten(t.props.style));
    expect(edges.length).toBeGreaterThanOrEqual(2);
    for (const e of edges) {
      expect(e.textShadowColor).toBe(tokens.light.canvas.mat);
      expect(e.textShadowOffset).toEqual({ width: 0, height: 0 });
    }
    const drop = screen.getByTestId("sticker-shadow-s1");
    const dropText = StyleSheet.flatten(drop.props.style);
    expect(dropText.textShadowColor).toBe(tokens.light.scrim);
    // A soft shadow round the cut-out: wider than the white edge, and faint.
    expect(dropText.textShadowRadius).toBeGreaterThan(edges[0].textShadowRadius);
    expect(dropText.opacity).toBeLessThan(1);
    // Only the top glyph is read; the layers under it are decoration.
    for (const t of [...screen.getAllByTestId("sticker-edge-s1"), drop]) expect(t.props.importantForAccessibility).toBe("no");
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

  it("the tape's root takes touches, so a strip can be tapped and dragged", async () => {
    const tape: CanvasItem = { ...row({ tape: "sage" }), id: "t1", kind: "tape", body: null, source: null, w: 0.36, h: 0.065 };
    await render(<TapeView item={tape} widthPx={400} />);
    expect(screen.getByTestId("canvas-item-t1").props.pointerEvents).not.toBe("none");
  });

  it("an unknown colour name draws as kraft, never an undefined fill", async () => {
    await render(<TapeStrip color={"mauve" as never} wPx={100} hPx={20} />);
    expect(screen.getByTestId("tape-fill").props.fill).toEqual({ type: 0, payload: processColor(tokens.light.canvas.tape.kraft) });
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

describe("DoodleView", () => {
  const doodle = (body: string): CanvasItem => ({ ...row({}), id: "d1", kind: "doodle", source: null, body, x: 0.1, y: 0.2, w: 0.5, h: 0.25, rotation: 0 });

  it("doodle renders a path per stroke with the pen colour", async () => {
    const body = JSON.stringify({
      v: 1,
      strokes: [
        { pen: "blue", size: 0.04, pts: [0, 0, 1, 1] },
        { pen: "ink", size: 0.02, pts: [0.5, 0.5] },
      ],
    });
    await render(<DoodleView item={doodle(body)} widthPx={400} />);
    const box = StyleSheet.flatten(screen.getByTestId("canvas-item-d1").props.style);
    expect(box).toMatchObject({ left: 40, top: 80, width: 200, height: 100 });
    const [blue, ink] = [screen.getByTestId("doodle-stroke-0"), screen.getByTestId("doodle-stroke-1")];
    // react-native-svg hands the native view a processed colour.
    const svgColor = (c: string) => ({ type: 0, payload: processColor(c) });
    expect(blue.props.stroke).toEqual(svgColor(tokens.light.canvas.pen.blue));
    expect(ink.props.stroke).toEqual(svgColor(tokens.light.canvas.ink));
    // size × w × widthPx: 0.04 × 0.5 × 400.
    expect(blue.props.strokeWidth).toBeCloseTo(8, 6);
    // Native enums: 1 is round for both; no fill is null.
    expect(blue.props).toMatchObject({ strokeLinecap: 1, strokeLinejoin: 1, fill: null });
    expect(blue.props.d).toBe("M 0 0 L 200 100");
  });

  it("corrupt doodle renders empty, and is still listed as Doodle", async () => {
    await render(<DoodleView item={doodle("{")} widthPx={400} />);
    expect(screen.getByTestId("canvas-item-d1")).toBeTruthy();
    expect(screen.queryByTestId("doodle-stroke-0")).toBeNull();
    expect(itemLabel(doodle("{"), undefined, () => undefined, () => undefined)).toBe("Doodle");
  });
});

describe("TapeStrip", () => {
  it("draws at the given size", async () => {
    await render(<TapeStrip color="sage" wPx={100} hPx={20} />);
    const box = StyleSheet.flatten(screen.getByTestId("tape-strip").props.style);
    expect(box).toMatchObject({ width: 100, height: 20 });
  });
});
