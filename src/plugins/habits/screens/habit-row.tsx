import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";

import { useTheme } from "@/theme/use-theme";

import type { Habit } from "../types";
import { HabitAvatar } from "./habit-avatar";

const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

/** "Later today" rows: visible and tickable, just quieter. */
export const FADED_OPACITY = 0.55;

/**
 * One habit on a list: avatar, name and meta (tap opens the habit), and the tick circle on the
 * right with a 48 dp target.
 */
export function HabitRow({
  habit,
  meta,
  faded = false,
  done = false,
  onToggle,
  onOpen,
}: {
  habit: Habit;
  meta: string;
  faded?: boolean;
  done?: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const { colors, space, font } = useTheme();
  const target = space.xxl + space.lg; // 48 dp
  const circle = space.xl + space.xs; // 28 dp

  return (
    <View
      testID={`habit-row-${habit.id}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        paddingLeft: space.lg,
        paddingRight: space.sm,
        opacity: faded ? FADED_OPACITY : 1,
      }}
    >
      <HabitAvatar emoji={habit.emoji} tint={habit.tint} size={space.xxl + space.sm} />
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens this habit"
        onPress={onOpen}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: target,
          justifyContent: "center",
          paddingVertical: space.sm,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Text testID={`habit-name-${habit.id}`} style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>
          {habit.name}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: font.small }}>{meta}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={done ? `Mark ${habit.name} not done` : `Mark ${habit.name} done`}
        accessibilityState={{ checked: done }}
        onPress={onToggle}
        style={{ width: target, height: target, alignItems: "center", justifyContent: "center" }}
      >
        <Animated.View
          style={{
            width: circle,
            height: circle,
            borderRadius: circle / 2,
            borderWidth: 2,
            borderColor: done ? colors.positive : colors.border,
            backgroundColor: done ? colors.positive : colors.background,
            alignItems: "center",
            justifyContent: "center",
            transitionProperty: ["backgroundColor", "borderColor"],
            transitionDuration: 180,
            transitionTimingFunction: EASE_OUT,
          }}
        >
          {done ? <Ionicons name="checkmark" size={space.lg + space.xs} color={colors.accentText} /> : null}
        </Animated.View>
      </Pressable>
    </View>
  );
}
