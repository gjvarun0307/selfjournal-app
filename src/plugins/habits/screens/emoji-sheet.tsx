import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { usePluginContext } from "@/core/app-provider";
import type { AppSettings } from "@/core/settings/app-settings";
import { useTheme } from "@/theme/use-theme";

import { lastEmoji } from "../emoji";
import { Sheet } from "./sheet";

export const NOT_EMOJI_LINE = "That doesn't look like an emoji. Try your keyboard's 😊 key.";
/** "A few to start with". */
export const STARTER_EMOJI = ["🎵", "🎨", "🏃", "🧘", "🌱", "✍️", "🍎", "💧"];

const RECENT_KEY = "emoji.recent";
const MAX_RECENT = 8;

function parseRecent(raw: string | null): string[] {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

/** Puts `emoji` first in the plugin's recent list: no duplicates, at most 8. */
export async function rememberEmoji(settings: AppSettings, emoji: string): Promise<void> {
  const recent = parseRecent(await settings.get(RECENT_KEY));
  const next = [emoji, ...recent.filter((e) => e !== emoji)].slice(0, MAX_RECENT);
  await settings.set(RECENT_KEY, JSON.stringify(next));
}

/**
 * Choosing a habit's emoji: a big preview, one field for the keyboard's emoji key or a paste, and
 * two rows of shortcuts. The field keeps only the last emoji it's given; text without one leaves
 * the emoji as it was and says so gently.
 */
export function EmojiSheet({
  visible,
  value,
  onDone,
  onClose,
}: {
  visible: boolean;
  value: string;
  onDone: (emoji: string) => void;
  onClose: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  const { settings } = usePluginContext("habits");
  const [draft, setDraft] = useState(value);
  const [notEmoji, setNotEmoji] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);

  // Each opening starts from the habit's current emoji and the latest recents.
  useEffect(() => {
    if (!visible) return;
    setDraft(value);
    setNotEmoji(false);
    let live = true;
    settings.get(RECENT_KEY).then(
      (raw) => live && setRecent(parseRecent(raw)),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [visible, value, settings]);

  const onChangeText = (text: string) => {
    // A backspace inside the current emoji (e.g. "✍️" losing its variation selector): keep it whole.
    if (text.length < draft.length && draft.startsWith(text)) {
      setNotEmoji(false);
      return;
    }
    // The field shows the current emoji, so what's new is the text without it.
    const added = text.includes(draft) ? text.replace(draft, "") : text;
    if (added.trim() === "") {
      // Only deleted: keep the emoji (one is always needed).
      setNotEmoji(false);
      return;
    }
    const found = lastEmoji(added);
    if (found) {
      setDraft(found);
      setNotEmoji(false);
    } else {
      setNotEmoji(true);
    }
  };

  const pick = (emoji: string) => {
    setDraft(emoji);
    setNotEmoji(false);
  };

  const done = async () => {
    onDone(draft);
    try {
      await rememberEmoji(settings, draft);
    } catch (e) {
      console.warn("[Habits] couldn't remember the emoji", e);
    }
  };

  const big = space.xxl * 3;
  const cell = space.xxl + space.lg; // 48 dp

  const shortcutRow = (title: string, list: string[]) =>
    list.length === 0 ? null : (
      <View style={{ gap: space.xs }}>
        <Text style={{ color: colors.textMuted, fontSize: font.small, fontWeight: "600" }}>{title}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {list.map((e) => (
            <Pressable
              key={e}
              accessibilityRole="button"
              accessibilityLabel={`Use ${e}`}
              accessibilityState={{ selected: e === draft }}
              onPress={() => pick(e)}
              style={({ pressed }) => ({
                width: cell,
                height: cell,
                borderRadius: cell / 2,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: e === draft ? colors.surfaceAlt : undefined,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text allowFontScaling={false} style={{ fontSize: font.title, color: colors.text }}>
                {e}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );

  return (
    <Sheet visible={visible} onClose={onClose} insetBottom>
      <View
        style={{
          alignSelf: "center",
          width: big,
          height: big,
          borderRadius: big / 2,
          backgroundColor: colors.surfaceAlt,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text testID="emoji-preview" allowFontScaling={false} style={{ fontSize: big / 2, color: colors.text }}>
          {draft}
        </Text>
      </View>
      <TextInput
        accessibilityLabel="Emoji"
        accessibilityHint="Type or paste an emoji"
        value={draft}
        onChangeText={onChangeText}
        autoCorrect={false}
        autoCapitalize="none"
        style={{
          minHeight: cell,
          paddingHorizontal: space.md,
          borderRadius: radius.md,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.background,
          color: colors.text,
          fontSize: font.title,
          textAlign: "center",
        }}
      />
      {notEmoji ? (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted, fontSize: font.small, textAlign: "center" }}>
          {NOT_EMOJI_LINE}
        </Text>
      ) : null}
      {shortcutRow("Used recently", recent)}
      {shortcutRow("A few to start with", STARTER_EMOJI)}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Use this"
        onPress={done}
        style={({ pressed }) => ({
          minHeight: cell,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: radius.pill,
          backgroundColor: colors.accent,
          marginTop: space.sm,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        })}
      >
        <Text style={{ color: colors.accentText, fontSize: font.body, fontWeight: "600" }}>Use this</Text>
      </Pressable>
    </Sheet>
  );
}
