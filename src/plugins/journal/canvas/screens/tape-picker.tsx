import { Pressable, Text, View } from "react-native";

import { Sheet } from "@/core/ui/sheet";
import { TAPE_COLORS, type TapeColor } from "@/theme/tokens";
import { useTheme } from "@/theme/use-theme";

/** The washi tape picker: six colour swatches named by colour. A tap picks one; the caller places it and closes. */
export function TapePicker({
  visible,
  onPick,
  onClose,
}: {
  visible: boolean;
  onPick: (c: TapeColor) => void;
  onClose: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  return (
    <Sheet visible={visible} onClose={onClose} insetBottom>
      <Text style={{ color: colors.textMuted, fontSize: font.small, fontWeight: "600" }}>Washi tape</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md }}>
        {TAPE_COLORS.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityLabel={`Washi tape, ${c}`}
            onPress={() => onPick(c)}
            style={({ pressed }) => ({
              width: space.xxl + space.xl,
              height: space.xxl + space.lg,
              borderRadius: radius.sm,
              backgroundColor: colors.canvas.tape[c],
              opacity: pressed ? 0.6 : 1,
            })}
          />
        ))}
      </View>
    </Sheet>
  );
}
