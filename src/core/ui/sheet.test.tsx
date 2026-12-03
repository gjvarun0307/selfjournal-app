import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet, Text, useColorScheme } from "react-native";

import { tokens } from "@/theme/tokens";

import { Sheet, sheetBehindProps } from "./sheet";

jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({ __esModule: true, default: jest.fn(() => "light") }));

// The panel is `accessibilityViewIsModal`, so queries treat the backdrop (its sibling) as hidden.
const backdrop = () => screen.getByLabelText("Close", { includeHiddenElements: true });
const backdropStyle = () => StyleSheet.flatten(backdrop().props.style);

describe("Sheet", () => {
  it.each(["light", "dark"] as const)("dims the screen with the %s scrim, and a backdrop tap closes it", async (scheme) => {
    jest.mocked(useColorScheme).mockReturnValue(scheme);
    const onClose = jest.fn();
    await render(
      <Sheet visible onClose={onClose}>
        <Text>Inside</Text>
      </Sheet>,
    );

    expect(screen.getByText("Inside")).toBeTruthy();
    expect(backdropStyle().backgroundColor).toBe(tokens[scheme].scrim);
    expect(backdropStyle().opacity).toBeGreaterThan(0);
    expect(backdropStyle().opacity).toBeLessThan(1);

    await fireEvent.press(backdrop());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("sits in a keyboard-avoiding container and scrolls its content", async () => {
    await render(
      <Sheet visible onClose={jest.fn()}>
        <Text>Inside</Text>
      </Sheet>,
    );
    const avoider = screen.getByTestId("sheet-keyboard-avoider", { includeHiddenElements: true });
    const scroll = screen.getByTestId("sheet-scroll", { includeHiddenElements: true });
    expect(within(avoider).getByTestId("sheet-scroll", { includeHiddenElements: true })).toBe(scroll);
    expect(scroll.props.keyboardShouldPersistTaps).toBe("handled");
    expect(screen.getByText("Inside")).toBeTruthy();
  });

  it("renders nothing when not visible", async () => {
    await render(
      <Sheet visible={false} onClose={jest.fn()}>
        <Text>Inside</Text>
      </Sheet>,
    );
    expect(screen.queryByText("Inside")).toBeNull();
    expect(screen.queryByLabelText("Close", { includeHiddenElements: true })).toBeNull();
  });
});

describe("sheetBehindProps", () => {
  it("hides what is behind an open sheet from screen readers", () => {
    expect(sheetBehindProps(true).importantForAccessibility).toBe("no-hide-descendants");
    expect(sheetBehindProps(false).importantForAccessibility).toBe("auto");
  });
});
