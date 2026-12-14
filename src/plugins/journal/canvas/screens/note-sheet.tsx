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
  initialHand = true,
  onSave,
  onClose,
}: {
  visible: boolean;
  initial?: string;
  /** The note's own face; a new note is handwritten. */
  initialHand?: boolean;
  onSave: (body: string, hand: boolean) => void;
  onClose: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  const [text, setText] = useState(initial ?? "");
  const [hand, setHand] = useState(initialHand);
  if (useChanged(visible) && visible) {
    setText(initial ?? "");
    setHand(initialHand);
  }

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
          <PillButton label="Handwritten" variant={hand ? "filled" : "outline"} selected={hand} onPress={() => setHand(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <PillButton label="Plain" variant={hand ? "outline" : "filled"} selected={!hand} onPress={() => setHand(false)} />
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: space.md }}>
        <View style={{ flex: 1 }}>
          <PillButton label="Cancel" variant="outline" onPress={onClose} />
        </View>
        <View style={{ flex: 1 }}>
          <PillButton label="Save" disabled={blank} onPress={() => onSave(text, hand)} />
        </View>
      </View>
    </Sheet>
  );
}
