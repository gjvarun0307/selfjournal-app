import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { tokens } from "@/theme/tokens";
import type { CanvasItem } from "../types";
import { CanvasItemView } from "./canvas-item-view";

jest.mock("@/core/media/media-image", () => ({ MediaImage: () => null }));

/** Decor is hidden from TalkBack, so queries must look at hidden elements too. */
const HIDDEN = { includeHiddenElements: true };

const textItem = (style: CanvasItem["style"]): CanvasItem => ({
  id: "t1",
  day: "2026-05-10",
  entryId: null,
  kind: "text",
  source: null,
  body: "Tea on the step",
  style,
  x: 0.2,
  y: 0.2,
  w: 0.5,
  h: 0.1,
  rotation: 0,
  font: 0.045,
  z: 1,
  hidden: false,
  touched: false,
});

const fontOf = () => StyleSheet.flatten(screen.getByText("Tea on the step").props.style).fontFamily;

describe("CanvasItemView note font", () => {
  it("a day note with hand uses the handwriting font", async () => {
    await render(<CanvasItemView item={textItem({ role: "note", tint: "sand", hand: true })} widthPx={400} />);
    expect(fontOf()).toBe(tokens.fontFamily.hand);
  });

  it("an old note without hand stays plain", async () => {
    await render(<CanvasItemView item={textItem({ role: "note", tint: "sand" })} widthPx={400} />);
    expect(fontOf()).toBeUndefined();
  });

  it("hand false is plain", async () => {
    await render(<CanvasItemView item={textItem({ role: "note", hand: false })} widthPx={400} />);
    expect(fontOf()).toBeUndefined();
  });
});

const fieldItem = (role: string, source: string, style: CanvasItem["style"] = {}): CanvasItem => ({
  ...textItem({ role: role as never, ...style }),
  id: "f1",
  entryId: "e1",
  kind: "field",
  source,
  body: null,
});

const entryWith = (fields: Record<string, string | number>) =>
  ({ id: "e1", day: "2026-05-10", typeId: "t", fields, photoIds: [], links: [] }) as never;

describe("CanvasItemView units", () => {
  it("a tag shows its unit: 62 h", async () => {
    await render(<CanvasItemView item={fieldItem("tag", "hours")} entry={entryWith({ hours: 62 })} widthPx={400} unit="h" />);
    expect(screen.getByText("62 h")).toBeTruthy();
  });

  it("no unit shows the bare number", async () => {
    await render(<CanvasItemView item={fieldItem("tag", "hours")} entry={entryWith({ hours: 62 })} widthPx={400} />);
    expect(screen.getByText("62")).toBeTruthy();
  });
});

describe("CanvasItemView decor", () => {
  it("a photo with style.tape draws a tape strip at its top", async () => {
    const photo: CanvasItem = { ...fieldItem("photo", "x", { tape: "sky" }), kind: "photo", source: "m1", w: 0.5, h: 0.4, x: 0.1, y: 0.1 };
    await render(<CanvasItemView item={photo} widthPx={400} />);
    const tape = StyleSheet.flatten(screen.getByTestId("photo-tape-f1", HIDDEN).props.style);
    expect(tape.width).toBeCloseTo(0.4 * 0.5 * 400, 6);
    expect(tape.height).toBeCloseTo(0.065 * 400, 6);
    expect(tape.transform).toEqual([{ rotate: "-6deg" }]);
    expect(tape.top).toBeLessThan(0);
  });

  it("a photo without style.tape draws none", async () => {
    const photo: CanvasItem = { ...fieldItem("photo", "x"), kind: "photo", source: "m1", w: 0.5, h: 0.4 };
    await render(<CanvasItemView item={photo} widthPx={400} />);
    expect(screen.queryByTestId("photo-tape-f1", HIDDEN)).toBeNull();
  });

  it("a title with style.corner draws the emoji, hidden from TalkBack", async () => {
    await render(<CanvasItemView item={fieldItem("title", "game", { corner: "🎮" })} entry={entryWith({ game: "Hades" })} widthPx={400} />);
    const corner = screen.getByTestId("corner-f1", HIDDEN);
    expect(corner.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(corner.props.accessibilityElementsHidden).toBe(true);
    expect(screen.getByText("🎮", { includeHiddenElements: true })).toBeTruthy();
  });

  it("a note slip with style.corner draws it too", async () => {
    await render(<CanvasItemView item={fieldItem("note", "text", { corner: "✨" })} entry={entryWith({ text: "Hi" })} widthPx={400} />);
    expect(screen.getByTestId("corner-f1", HIDDEN)).toBeTruthy();
  });

  it("the corner sticker sits on the box's top-right corner, centred on it, so it doesn't cover the text", async () => {
    // On the device a corner drawn inside the slip hid the end of its first line.
    await render(<CanvasItemView item={fieldItem("note", "text", { corner: "✨" })} entry={entryWith({ text: "Hi" })} widthPx={400} />);
    const corner = StyleSheet.flatten(screen.getByTestId("corner-f1", HIDDEN).props.style);
    expect(corner.width).toBeCloseTo(0.06 * 400, 6);
    expect(corner.top).toBeCloseTo(-corner.width / 2, 6);
    expect(corner.right).toBeCloseTo(-corner.width / 2, 6);
  });
});
