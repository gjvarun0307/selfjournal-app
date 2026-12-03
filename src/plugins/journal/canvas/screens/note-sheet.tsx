import { useState } from "react";
import { TextInput, View } from "react-native";

import { PillButton } from "@/core/ui/pill-button";
import { Sheet } from "@/core/ui/sheet";
import { useChanged } from "@/core/ui/use-changed";
import { useTheme } from "@/theme/use-theme";

/**
 * Writes a day text note: a new one (empty) or an existing one (`initial`). Save is off while the text
 * is blank. Each opening starts again from `initial`.
 */
export function NoteSheet({
  visible,
  initial,
  onSave,
  onClose,
}: {
  visible: boolean;
  initial?: string;
  onSave: (body: string) => void;
  onClose: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  const [text, setText] = useState(initial ?? "");
  if (useChanged(visible) && visible) setText(initial ?? "");

  const blank = text.trim() === "";

  return (
    <Sheet visible={visible} onClose={onClose}>
      <TextInput
        accessibilityLabel="Note"
        value={text}
        onChangeText={setText}
        placeholder="A few words for the page"
        placeholderTextColor={colors.textMuted}
        multiline
        autoFocus
        textAlignVertical="top"
        style={{
          minHeight: space.xxl * 4,
          paddingHorizontal: space.md,
          paddingVertical: space.md,
          borderRadius: radius.md,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          color: colors.text,
          fontSize: font.body,
        }}
      />
      <View style={{ flexDirection: "row", gap: space.md }}>
        <View style={{ flex: 1 }}>
          <PillButton label="Cancel" variant="outline" onPress={onClose} />
        </View>
        <View style={{ flex: 1 }}>
          <PillButton label="Save" disabled={blank} onPress={() => onSave(text)} />
        </View>
      </View>
    </Sheet>
  );
}
