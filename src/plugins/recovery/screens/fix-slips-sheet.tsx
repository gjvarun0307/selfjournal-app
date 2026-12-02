import { Pressable, ScrollView, Text, View } from "react-native";

import type { DayKey } from "@/core/days/days";
import { shortDate } from "@/core/days/format";
import { PillButton } from "@/core/ui/pill-button";
import { Sheet } from "@/core/ui/sheet";
import { useTheme } from "@/theme/use-theme";

/**
 * For correcting a slip logged by mistake, not for review (design §7): the logged days as dates, each with
 * Remove. Nothing here counts them.
 */
export function FixSlipsSheet({
  visible,
  slips,
  today,
  onRemove,
  onClose,
}: {
  visible: boolean;
  /** Newest first. */
  slips: DayKey[];
  today: DayKey;
  onRemove: (day: DayKey) => void;
  onClose: () => void;
}) {
  const { colors, space, font } = useTheme();
  return (
    <Sheet visible={visible} onClose={onClose} insetBottom>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
        Logged days
      </Text>
      <ScrollView style={{ maxHeight: (space.xxl + space.lg) * 6 }}>
        {slips.map((day) => {
          const date = shortDate(day, today);
          return (
            <View key={day} style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
              <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{date}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${date}`}
                onPress={() => onRemove(day)}
                style={{ minHeight: space.xxl + space.lg, justifyContent: "center", paddingHorizontal: space.sm }}
              >
                <Text style={{ color: colors.accent, fontSize: font.body }}>Remove</Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
      <PillButton label="Done" variant="outline" onPress={onClose} />
    </Sheet>
  );
}
