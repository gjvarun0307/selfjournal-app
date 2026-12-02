import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { tokens } from "@/theme/tokens";

import { PillButton } from "./pill-button";

const colors = tokens.light;
const style = () => StyleSheet.flatten(screen.getByRole("button").props.style);

describe("PillButton", () => {
  it("is a button that calls onPress", async () => {
    const onPress = jest.fn();
    await render(<PillButton label="Save" onPress={onPress} />);
    expect(screen.getByRole("button")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("filled uses the accent background", async () => {
    await render(<PillButton label="Save" onPress={jest.fn()} />);
    expect(style().backgroundColor).toBe(colors.accent);
  });

  it("outline has a border and quiet has neither border nor background", async () => {
    const { rerender } = await render(<PillButton label="Save" onPress={jest.fn()} variant="outline" />);
    expect(style().borderWidth).toBe(1);
    expect(style().borderColor).toBe(colors.border);
    await rerender(<PillButton label="Save" onPress={jest.fn()} variant="quiet" />);
    expect(style().borderWidth).toBe(0);
    expect(style().backgroundColor).toBeUndefined();
  });

  it("disabled ignores presses and says so", async () => {
    const onPress = jest.fn();
    await render(<PillButton label="Save" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByRole("button"));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole("button").props.accessibilityState.disabled).toBe(true);
  });

  it("uses accessibilityLabel when given", async () => {
    await render(<PillButton label="Save" accessibilityLabel="Save the pause" onPress={jest.fn()} />);
    expect(screen.getByLabelText("Save the pause")).toBeTruthy();
  });
});
