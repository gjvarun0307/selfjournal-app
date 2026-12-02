import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { Keyboard, StyleSheet, Text, type KeyboardEvent } from "react-native";

import { tokens } from "@/theme/tokens";

import { KeyboardForm } from "./keyboard-form";

type Listener = (e: KeyboardEvent | null) => void;
let listeners: Record<string, Listener[]> = {};

/** Android sends keyboardDid*, iOS (jest's default platform) keyboardWill*; fire whichever is listened to. */
async function keyboard(event: "Show" | "Hide", e: KeyboardEvent | null) {
  await act(async () => {
    for (const l of [...(listeners[`keyboardDid${event}`] ?? []), ...(listeners[`keyboardWill${event}`] ?? [])]) l(e);
  });
}

beforeEach(() => {
  listeners = {};
  jest.spyOn(Keyboard, "addListener").mockImplementation((name, l) => {
    (listeners[name] ??= []).push(l as Listener);
    return { remove: () => undefined } as unknown as ReturnType<typeof Keyboard.addListener>;
  });
});
afterEach(() => jest.restoreAllMocks());

const form = () => screen.getByTestId("keyboard-form");
const padding = () => StyleSheet.flatten(form().props.style).paddingBottom ?? 0;

/** The form fills a 800-tall screen below the header; a 300-tall keyboard opens. */
async function openKeyboard(top: number) {
  await fireEvent(form(), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 800 - top } }, persist: () => {} });
  const shown = { endCoordinates: { screenX: 0, screenY: 500, width: 400, height: 300 } } as KeyboardEvent;
  await keyboard("Show", shown);
}

describe("KeyboardForm", () => {
  it("pads the screen by the keyboard's height below the header, so the bottom bar stays above it", async () => {
    await render(
      <HeaderHeightContext.Provider value={88}>
        <KeyboardForm>
          <Text>Save</Text>
        </KeyboardForm>
      </HeaderHeightContext.Provider>,
    );
    expect(padding()).toBe(0);
    await openKeyboard(88);
    expect(padding()).toBe(300);

    await keyboard("Hide", null);
    expect(padding()).toBe(0);
  });

  it("works outside a header", async () => {
    await render(
      <KeyboardForm>
        <Text>Save</Text>
      </KeyboardForm>,
    );
    await openKeyboard(0);
    expect(padding()).toBe(300);
  });

  it("fills the screen with the background colour", async () => {
    await render(
      <KeyboardForm>
        <Text>Save</Text>
      </KeyboardForm>,
    );
    const style = StyleSheet.flatten(form().props.style);
    expect(style.flex).toBe(1);
    expect(style.backgroundColor).toBe(tokens.light.background);
    expect(screen.getByText("Save")).toBeTruthy();
  });
});
