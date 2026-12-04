import { Text, View } from "react-native";

import type { EntryLink } from "@/core/entry-links";
import { useTheme } from "@/theme/use-theme";

/**
 * A small label for what an entry is about, e.g. "🎹 Piano". Not pressable yet. With `fontSize` (px) the
 * chip's padding scales with it; left out, it is a card's chip.
 */
export function LinkChip({ link, fontSize }: { link: EntryLink; fontSize?: number }) {
  const { colors, space, radius, font } = useTheme();
  const k = fontSize === undefined ? 1 : fontSize / font.small;
  return (
    <View
      style={{
        alignSelf: "flex-start",
        // A long label shrinks and ends in "…" instead of running past the card.
        maxWidth: "100%",
        flexShrink: 1,
        paddingHorizontal: space.md * k,
        paddingVertical: space.xs * k,
        borderRadius: radius.pill,
        backgroundColor: colors.surfaceAlt,
      }}
    >
      <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.text, fontSize: fontSize ?? font.small }}>
        {`${link.emoji} ${link.label}`}
      </Text>
    </View>
  );
}

/** Each of an entry's links as a chip, wrapping onto new lines. `fontSize` as for `LinkChip`. */
export function LinkChips({ links, fontSize }: { links: EntryLink[]; fontSize?: number }) {
  const { space, font } = useTheme();
  if (links.length === 0) return null;
  const k = fontSize === undefined ? 1 : fontSize / font.small;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm * k }}>
      {links.map((l) => (
        <LinkChip key={`${l.pluginId}:${l.refId}`} link={l} fontSize={fontSize} />
      ))}
    </View>
  );
}
