import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";

import type { CardTint } from "@/core/entry-types/types";
import { useTheme } from "@/theme/use-theme";

/**
 * A habit's round emoji "profile picture" on its tint. With `onPress` it becomes a button and
 * shows a small pencil badge, so it reads as something you can change.
 */
export function HabitAvatar({
  emoji,
  tint,
  size,
  onPress,
  emojiTestID,
}: {
  emoji: string;
  tint: CardTint;
  size: number;
  onPress?: () => void;
  emojiTestID?: string;
}) {
  const { colors, space } = useTheme();
  const badge = Math.max(space.lg + space.xs, Math.round(size / 3));
  const face = (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.tints[tint],
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text testID={emojiTestID} allowFontScaling={false} style={{ fontSize: Math.round(size * 0.5), color: colors.text }}>
        {emoji}
      </Text>
    </View>
  );

  if (!onPress) {
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        {face}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Change emoji"
      onPress={onPress}
      hitSlop={space.sm}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {face}
      <View
        style={{
          position: "absolute",
          right: 0,
          bottom: 0,
          width: badge,
          height: badge,
          borderRadius: badge / 2,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name="pencil" size={Math.round(badge * 0.55)} color={colors.text} />
      </View>
    </Pressable>
  );
}
