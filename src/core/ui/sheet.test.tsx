import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet, Text, useColorScheme } from "react-native";

import { tokens } from "@/theme/tokens";

import { keyboardOverlap, Sheet, sheetBehindProps } from "./sheet";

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

  it("sits in a keyboard-padded container and scrolls its content", async () => {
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
    // Not measured yet and no keyboard: the panel sits at the bottom.
    expect(StyleSheet.flatten(avoider.props.style).paddingBottom).toBe(0);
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

describe("keyboardOverlap", () => {
  // Window coordinates seen on the emulator (px; the helper only needs one unit for both).
  const keyboardTop = 1517;

  it("covers the part of a sheet under a stack header that the keyboard reaches", () => {
    // /lifestats: the sheet starts below the header (210) and reaches the bottom edge (2400).
    expect(keyboardOverlap({ top: 210, height: 2190 }, keyboardTop)).toBe(883);
  });

  it("uses the sheet's own bottom on a tab screen, which ends above the tab bar", () => {
    // A tab: the sheet ends at the tab bar's top (2209), so less of it is under the keyboard.
    expect(keyboardOverlap({ top: 210, height: 1999 }, keyboardTop)).toBe(692);
  });

  it("is the same wherever the sheet starts, for the same bottom edge", () => {
    expect(keyboardOverlap({ top: 0, height: 2400 }, keyboardTop)).toBe(
      keyboardOverlap({ top: 210, height: 2190 }, keyboardTop),
    );
  });

  it("is 0 with the keyboard closed, before measuring, or when the keyboard is below the sheet", () => {
    expect(keyboardOverlap({ top: 210, height: 2190 }, null)).toBe(0);
    expect(keyboardOverlap(null, keyboardTop)).toBe(0);
    expect(keyboardOverlap({ top: 210, height: 1000 }, keyboardTop)).toBe(0);
  });
});

describe("sheetBehindProps", () => {
  it("hides what is behind an open sheet from screen readers", () => {
    expect(sheetBehindProps(true).importantForAccessibility).toBe("no-hide-descendants");
    expect(sheetBehindProps(false).importantForAccessibility).toBe("auto");
  });
});
