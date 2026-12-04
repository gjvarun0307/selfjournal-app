import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { tokens } from "@/theme/tokens";
import type { CanvasItem } from "../types";
import { CanvasItemView } from "./canvas-item-view";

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
