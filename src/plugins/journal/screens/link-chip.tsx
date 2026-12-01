import { Text, View } from "react-native";

import type { EntryLink } from "@/core/entry-links";
import { useTheme } from "@/theme/use-theme";

/** A small label for what an entry is about, e.g. "🎹 Piano". Not pressable yet. */
export function LinkChip({ link }: { link: EntryLink }) {
  const { colors, space, radius, font } = useTheme();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        // A long label shrinks and ends in "…" instead of running past the card.
        maxWidth: "100%",
        flexShrink: 1,
        paddingHorizontal: space.md,
        paddingVertical: space.xs,
        borderRadius: radius.pill,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.text, fontSize: font.small }}>
        {`${link.emoji} ${link.label}`}
      </Text>
    </View>
  );
}

/** Each of an entry's links as a chip, wrapping onto new lines. */
export function LinkChips({ links }: { links: EntryLink[] }) {
  const { space } = useTheme();
  if (links.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
      {links.map((l) => (
        <LinkChip key={`${l.pluginId}:${l.refId}`} link={l} />
      ))}
    </View>
  );
}
