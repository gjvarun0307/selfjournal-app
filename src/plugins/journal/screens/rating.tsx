import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, View } from "react-native";

import { tokens } from "@/theme/tokens";
import { useTheme } from "@/theme/use-theme";

const STARS = [1, 2, 3, 4, 5];
/** A star's size and the gap between stars on a card, in dp; a sized row keeps their proportion. */
const STAR = tokens.space.lg + tokens.space.xs;
const GAP = tokens.space.xs;

/** The largest star size (px) whose row of five, with its gaps, fits `width` px. */
export function starSizeToFit(width: number): number {
  return width / (STARS.length + ((STARS.length - 1) * GAP) / STAR);
}

/**
 * Five stars in the accent colour, each `size` px (a card's size when left out), gaps in proportion.
 * Interactive only when `onChange` is given.
 */
export function Rating({ value, onChange, size }: { value: number; onChange?: (value: number) => void; size?: number }) {
  const { colors, space } = useTheme();
  const star = size ?? STAR;
  const gap = (GAP * star) / STAR;
  const icon = (n: number) => <Ionicons name={n <= value ? "star" : "star-outline"} size={star} color={colors.accent} />;
  if (!onChange) {
    // Read-only: one element with the value, so a screen reader doesn't step through five stars.
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${value} of 5 stars`}
        style={{ flexDirection: "row", gap }}
      >
        {STARS.map((n) => (
          <View key={n}>{icon(n)}</View>
        ))}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: "row", gap }}>
      {STARS.map((n) => (
        <Pressable
          key={n}
          accessibilityRole="button"
          accessibilityLabel={`Rate ${n} of 5`}
          accessibilityState={{ selected: n === value }}
          hitSlop={space.xs}
          onPress={() => onChange(n)}
        >
          {icon(n)}
        </Pressable>
      ))}
    </View>
  );
}
