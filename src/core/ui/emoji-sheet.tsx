import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { lastEmoji } from "@/core/emoji";
import type { AppSettings } from "@/core/settings/app-settings";
import { useTheme } from "@/theme/use-theme";

import { PillButton } from "./pill-button";
import { Sheet } from "./sheet";
import { useChanged } from "./use-changed";

export const NOT_EMOJI_LINE = "That doesn't look like an emoji. Try your keyboard's 😊 key.";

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

/** Puts `emoji` first in the shared recent list: no duplicates, at most 8. */
export async function rememberEmoji(settings: AppSettings, emoji: string): Promise<void> {
  const recent = parseRecent(await settings.get(RECENT_KEY));
  const next = [emoji, ...recent.filter((e) => e !== emoji)].slice(0, MAX_RECENT);
  await settings.set(RECENT_KEY, JSON.stringify(next));
}

/**
 * Choosing an emoji: a big preview, one field for the keyboard's emoji key or a paste, and
 * two rows of shortcuts (recently used, then the caller's `shortcuts`). The field keeps only the last emoji it's given; text without one leaves
 * the emoji as it was and says so gently.
 */
export function EmojiSheet({
  visible,
  value,
  shortcuts,
  settings,
  onDone,
  onClose,
}: {
  visible: boolean;
  value: string;
  /** Offered under "A few to start with". */
  shortcuts: readonly string[];
  /** The caller's own (plugin-scoped) settings: recents are read from and kept here. */
  settings: AppSettings;
  onDone: (emoji: string) => void;
  onClose: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  const [draft, setDraft] = useState(value);
  const [notEmoji, setNotEmoji] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);

  // Each opening starts from the current emoji and the latest recents.
  const opening = useChanged(visible ? value : null) && visible;
  if (opening) {
    setDraft(value);
    setNotEmoji(false);
  }
  useEffect(() => {
    if (!visible) return;
    let live = true;
    settings.get(RECENT_KEY).then(
      (raw) => live && setRecent(parseRecent(raw)),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [visible, settings]);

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
      console.warn("[Emoji] couldn't remember the emoji", e);
    }
  };

  const big = space.xxl * 3;
  const cell = space.xxl + space.lg; // 48 dp

  const shortcutRow = (title: string, list: readonly string[]) =>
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
      {shortcutRow("A few to start with", shortcuts)}
      <View style={{ marginTop: space.sm }}>
        <PillButton label="Use this" onPress={() => void done()} />
      </View>
    </Sheet>
  );
}
