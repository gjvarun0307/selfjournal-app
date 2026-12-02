import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { useTheme } from "@/theme/use-theme";

// Small controls shared by the behaviour form and its wins editor.

/** 48 dp, the smallest touch target. */
export function useTarget(): number {
  const { space } = useTheme();
  return space.xxl + space.lg;
}

export function FieldLabel({ text }: { text: string }) {
  const { colors, font } = useTheme();
  return (
    <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>
      {text}
    </Text>
  );
}

/** A text field's look. */
export function useInputStyle() {
  const { colors, space, radius, font } = useTheme();
  return {
    minHeight: useTarget(),
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    borderRadius: radius.md,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: font.body,
  };
}

/** One choice in a row of radio chips. */
export function Chip({
  testID,
  label,
  selected,
  onPress,
}: {
  testID: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  const target = useTarget();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: target,
        justifyContent: "center",
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? colors.accent : colors.border,
        backgroundColor: selected ? colors.accent : colors.surface,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text style={{ color: selected ? colors.accentText : colors.text, fontSize: font.body }}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  const { space } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
      {children}
    </View>
  );
}

function RoundButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: "add" | "remove";
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors, space } = useTheme();
  const target = useTarget();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: target,
        height: target,
        borderRadius: target / 2,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icon} size={space.xl} color={colors.text} />
    </Pressable>
  );
}

/** − value + for a whole number between `min` and `max`. */
export function Stepper({
  value,
  min,
  max,
  shown,
  lessLabel,
  moreLabel,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  /** What the number reads as: "10 years". */
  shown: string;
  lessLabel: string;
  moreLabel: string;
  onChange: (n: number) => void;
}) {
  const { colors, space, font } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
      <RoundButton label={lessLabel} icon="remove" disabled={value <= min} onPress={() => onChange(Math.max(min, value - 1))} />
      <Text style={{ color: colors.text, fontSize: font.body, minWidth: space.xxl * 3, textAlign: "center" }}>{shown}</Text>
      <RoundButton label={moreLabel} icon="add" disabled={value >= max} onPress={() => onChange(Math.min(max, value + 1))} />
    </View>
  );
}
