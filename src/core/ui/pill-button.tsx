import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text } from "react-native";

import { useTheme } from "@/theme/use-theme";

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * The app's action pill: filled (accent), outline (border) or quiet (text only). It stretches to the
 * width it is given; in a row, wrap it in a `flex: 1` view.
 */
export function PillButton({
  label,
  onPress,
  variant = "filled",
  icon,
  disabled = false,
  selected,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  variant?: "filled" | "outline" | "quiet";
  icon?: string;
  disabled?: boolean;
  /** For a pill that is one choice of a few: reported to TalkBack as selected or not. */
  selected?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors, space, radius, font } = useTheme();
  const textColor = variant === "filled" ? colors.accentText : variant === "quiet" ? colors.textMuted : colors.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? { disabled } : { disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.xs,
        minHeight: space.xxl + space.lg,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        backgroundColor: variant === "filled" ? colors.accent : variant === "outline" ? colors.surface : undefined,
        borderWidth: variant === "outline" ? 1 : 0,
        borderColor: colors.border,
        opacity: disabled ? 0.6 : 1,
        transform: [{ scale: pressed && variant !== "quiet" ? 0.97 : 1 }],
      })}
    >
      {icon ? <Ionicons name={icon as IconName} size={font.body} color={textColor} /> : null}
      <Text style={{ color: textColor, fontSize: font.body, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
