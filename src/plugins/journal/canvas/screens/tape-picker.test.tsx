import { StyleSheet } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { TAPE_COLORS } from "@/theme/tokens";
import { TapePicker } from "./tape-picker";

describe("TapePicker", () => {
  it("six swatches named by colour; a tap picks it", async () => {
    const onPick = jest.fn();
    await render(<TapePicker visible onPick={onPick} onClose={jest.fn()} />);
    for (const c of TAPE_COLORS) expect(screen.getByLabelText(`Washi tape, ${c}`)).toBeTruthy();
    expect(TAPE_COLORS).toHaveLength(6);
    await fireEvent.press(screen.getByLabelText("Washi tape, sky"));
    expect(onPick).toHaveBeenCalledWith("sky");
  });

  it("each swatch is at least 48dp tall and wide", async () => {
    await render(<TapePicker visible onPick={jest.fn()} onClose={jest.fn()} />);
    for (const c of TAPE_COLORS) {
      const style = StyleSheet.flatten(screen.getByLabelText(`Washi tape, ${c}`).props.style);
      expect(style.width).toBeGreaterThanOrEqual(48);
      expect(style.height).toBeGreaterThanOrEqual(48);
    }
  });
});
