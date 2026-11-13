import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useTheme } from "@/theme/use-theme";

import { STARTERS, type Starter } from "../starters";

/** "New habit" starts here: a short list of starters that only pre-fill the form, plus "Make my own". */
export function StarterPicker({ onPick }: { onPick: (starter: Starter | null) => void }) {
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
        Pick one to start from. You can change anything next.
      </Text>
      {STARTERS.map((s) => row(s.name, s.emoji, s.name, () => onPick(s)))}
      {row("own", null, "Make my own", () => onPick(null))}
    </ScrollView>
  );
}
