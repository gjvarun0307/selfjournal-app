import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Switch, Text, View } from "react-native";

import { Sheet } from "@/core/ui/sheet";
import { useTheme } from "@/theme/use-theme";

/** The round + button floating over the page. */
export function AddButton({ onPress }: { onPress: () => void }) {
  const { colors, space, radius } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add to the page"
      onPress={onPress}
      style={({ pressed }) => ({
        position: "absolute",
        right: space.lg,
        bottom: space.lg,
        width: space.xxl + space.xl,
        height: space.xxl + space.xl,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radius.pill,
        backgroundColor: colors.accent,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Ionicons name="add" size={space.xl + space.xs} color={colors.accentText} />
    </Pressable>
  );
}

/** The + sheet: an entry, a text note, a photo, a sticker, washi tape, a doodle or a GIF. Each choice closes the sheet first (the caller's handlers do). */
export function AddSheet({
  visible,
  onClose,
  onEntry,
  onNote,
  onPhoto,
  onSticker,
  onTape,
  onDoodle,
  onGif,
  variation,
  onVariation,
}: {
  visible: boolean;
  onClose: () => void;
  onEntry: () => void;
  onNote: () => void;
  onPhoto: () => void;
  onSticker: () => void;
  onTape: () => void;
  onDoodle: () => void;
  onGif: () => void;
  variation: boolean;
  onVariation: (on: boolean) => void;
}) {
  const { colors, space, font } = useTheme();
  return (
    <Sheet visible={visible} onClose={onClose}>
      <AddRow icon="document-text-outline" label="Entry" onPress={onEntry} />
      <AddRow icon="create-outline" label="Text note" onPress={onNote} />
      <AddRow icon="image-outline" label="Photo" onPress={onPhoto} />
      <AddRow icon="happy-outline" label="Sticker" onPress={onSticker} />
      <AddRow icon="bandage-outline" label="Washi tape" onPress={onTape} />
      <AddRow icon="brush-outline" label="Doodle" hint="Draws with one finger. It can't be used with TalkBack." onPress={onDoodle} />
      <AddRow icon="film-outline" label="GIF" onPress={onGif} />
      <View style={{ height: 1, backgroundColor: colors.border, marginVertical: space.sm }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: space.xxl + space.lg, paddingHorizontal: space.md }}>
        <Text style={{ flex: 1, color: colors.text, fontSize: font.body, fontWeight: "600" }}>Vary layouts a little</Text>
        <Switch
          accessibilityLabel="Vary layouts a little"
          value={variation}
          accessibilityState={{ checked: variation }}
          onValueChange={onVariation}
          trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
          thumbColor={colors.surface}
          ios_backgroundColor={colors.surfaceAlt}
        />
      </View>
    </Sheet>
  );
}

/** One choice in the + sheet. */
function AddRow({
  icon,
  label,
  hint,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
  onPress: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        minHeight: space.xxl + space.lg,
        paddingHorizontal: space.md,
        borderRadius: radius.md,
        backgroundColor: pressed ? colors.border : undefined,
      })}
    >
      <Ionicons name={icon} size={font.title} color={colors.textMuted} />
      <Text style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
