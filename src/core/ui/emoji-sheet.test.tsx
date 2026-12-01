import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { CORE_MIGRATIONS } from "@/core/db/core-migrations";
import { runMigrations } from "@/core/db/migrations";
import { createTestServices } from "@/core/test-services";
import { scopedSettings } from "@/core/settings/app-settings";
import { tokens } from "@/theme/tokens";

import { EmojiSheet, NOT_EMOJI_LINE } from "./emoji-sheet";

const PREFIX = "plugin.test.";
const RECENT = `${PREFIX}emoji.recent`;
const SHORTCUTS = ["🎵", "🎨", "🏃", "🧘", "🌱", "✍️", "🍎", "💧"];

async function setup(value = "✨", recent?: string[]) {
  const core = createTestServices();
  await runMigrations(core.db, CORE_MIGRATIONS);
  if (recent) await core.settings.set(RECENT, JSON.stringify(recent));
  const onDone = jest.fn();
  const onClose = jest.fn();
  await render(
    <EmojiSheet
      visible
      value={value}
      shortcuts={SHORTCUTS}
      settings={scopedSettings(core.settings, PREFIX)}
      onDone={onDone}
      onClose={onClose}
    />,
  );
  await screen.findByLabelText("Emoji");
  return { core, onDone, onClose };
}

const preview = () => screen.getByTestId("emoji-preview").props.children;
const recents = async (core: ReturnType<typeof createTestServices>) =>
  JSON.parse((await core.settings.get(RECENT)) ?? "[]") as string[];

describe("EmojiSheet", () => {
  it("typing 🎹 sets 🎹", async () => {
    await setup();
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "✨🎹");
    expect(preview()).toBe("🎹");
    expect(screen.queryByText(NOT_EMOJI_LINE)).toBeNull();
  });

  it("pasting 'hello 🎵' keeps only the emoji", async () => {
    await setup();
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "hello 🎵");
    expect(preview()).toBe("🎵");
  });

  it("pasting 'piano' keeps the previous emoji and shows the gentle line in the muted colour", async () => {
    await setup("🎹");
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "🎹piano");
    expect(preview()).toBe("🎹");
    const line = screen.getByText(NOT_EMOJI_LINE);
    expect(StyleSheet.flatten(line.props.style).color).toBe(tokens.light.textMuted);
    expect(NOT_EMOJI_LINE).toBe("That doesn't look like an emoji. Try your keyboard's 😊 key.");
    // The field's whole text replaced by a paste.
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "piano");
    expect(preview()).toBe("🎹");
    expect(screen.getByText(NOT_EMOJI_LINE)).toBeTruthy();

    // A real emoji afterwards clears the line.
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "🎹🎵");
    expect(preview()).toBe("🎵");
    expect(screen.queryByText(NOT_EMOJI_LINE)).toBeNull();
  });

  it("a backspace keeps the emoji whole", async () => {
    await setup("✍️");
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "✍");
    expect(preview()).toBe("✍️");
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "");
    expect(preview()).toBe("✍️");
    expect(screen.queryByText(NOT_EMOJI_LINE)).toBeNull();
  });

  it("offers the shortcuts it is given", async () => {
    await setup();
    await fireEvent.press(screen.getByLabelText("Use 🌱"));
    expect(preview()).toBe("🌱");
  });

  it("'Use this' calls onDone and records the emoji in recents: most recent first, no duplicates, max 8", async () => {
    const { core, onDone } = await setup("✨", ["🎵", "🎨", "🏃", "🧘", "🌱", "🍎", "💧", "🎹"]);
    expect(screen.getByText("Used recently")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "🍎");
    await fireEvent.press(screen.getByLabelText("Use this"));
    expect(onDone).toHaveBeenCalledWith("🍎");
    expect(await recents(core)).toEqual(["🍎", "🎵", "🎨", "🏃", "🧘", "🌱", "💧", "🎹"]);
  });

  it("caps recents at 8, dropping the oldest", async () => {
    const { core, onDone } = await setup("✨", ["🎵", "🎨", "🏃", "🧘", "🌱", "🍎", "💧", "🎹"]);
    await fireEvent.changeText(screen.getByLabelText("Emoji"), "🚀");
    await fireEvent.press(screen.getByLabelText("Use this"));
    expect(onDone).toHaveBeenCalledWith("🚀");
    expect(await recents(core)).toEqual(["🚀", "🎵", "🎨", "🏃", "🧘", "🌱", "🍎", "💧"]);
  });

  it("a recent emoji is a shortcut", async () => {
    await setup("✨", ["🎹"]);
    await fireEvent.press(screen.getByLabelText("Use 🎹"));
    expect(preview()).toBe("🎹");
  });

  it("reads recents from the settings it is given, and never from an unscoped key", async () => {
    const { core } = await setup("✨", ["🎹"]);
    await core.settings.set("emoji.recent", JSON.stringify(["🚀"]));
    expect(screen.getByLabelText("Use 🎹")).toBeTruthy();
    expect(screen.queryByLabelText("Use 🚀")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Use this"));
    expect(await core.settings.get("emoji.recent")).toBe(JSON.stringify(["🚀"]));
  });
});
