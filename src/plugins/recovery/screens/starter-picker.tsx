import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useTheme } from "@/theme/use-theme";

import { STARTERS, type RecoveryStarter } from "../starters";

/** "New" starts here: "Start from scratch", then starters that only pre-fill the form. */
export function StarterPicker({ onPick }: { onPick: (starter: RecoveryStarter | null) => void }) {
  const { colors, space, radius, font } = useTheme();
  const row = (key: string, emoji: string | null, label: string, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        minHeight: space.xxl + space.xl,
        paddingHorizontal: space.lg,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          width: space.xxl + space.sm,
          height: space.xxl + space.sm,
          borderRadius: radius.pill,
          backgroundColor: colors.surfaceAlt,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {emoji ? (
          <Text allowFontScaling={false} style={{ fontSize: font.title, color: colors.text }}>
            {emoji}
          </Text>
        ) : (
          <Ionicons name="add" size={font.title} color={colors.text} />
        )}
      </View>
      <Text style={{ flex: 1, color: colors.text, fontSize: font.body, fontWeight: "600" }}>{label}</Text>
      <Ionicons name="chevron-forward" size={font.body} color={colors.textMuted} />
    </Pressable>
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: space.lg, gap: space.md }}
    >
      <Text style={{ color: colors.textMuted, fontSize: font.body, lineHeight: font.body * 1.4 }}>
        What would you like to step away from? Pick one to start from, and change anything next.
      </Text>
      {row("scratch", null, "Start from scratch", () => onPick(null))}
      {STARTERS.map((s) => row(s.name, s.emoji, s.name, () => onPick(s)))}
    </ScrollView>
  );
}
