import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef } from "react";
import { Pressable, Text, View } from "react-native";

import type { DayKey } from "@/core/days/days";
import { useTheme } from "@/theme/use-theme";

import type { Habit } from "../types";
import { Sheet } from "./sheet";

/** Everything the sheet shows after a tick on the Habits tab. */
export interface TickMoment {
  habit: Habit;
  day: DayKey;
  /** This tick reached the week's goal: the habit's weekly target. */
  weeklyTarget: number | null;
  /** The one celebration line. */
  line: string;
  /** The journal question, or null when Journal is off or today already has a linked entry. */
  question: string | null;
}

/** Without a question the sheet has no buttons and closes itself after this long. */
export const AUTO_CLOSE_MS = 4000;

export function TickSheet({
  moment,
  onClose,
  onWrite,
}: {
  moment: TickMoment | null;
  onClose: () => void;
  onWrite: (m: TickMoment) => void;
}) {
  const { colors, space, radius, font } = useTheme();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const quiet = moment !== null && moment.question === null;

  useEffect(() => {
    if (!moment || moment.question !== null) return;
    const t = setTimeout(() => closeRef.current(), AUTO_CLOSE_MS);
    return () => clearTimeout(t);
  }, [moment]);

  const pill = (text: string, background: string, icon?: "checkmark-circle") => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        alignSelf: "flex-start",
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: radius.pill,
        backgroundColor: background,
      }}
    >
      {icon ? <Ionicons name={icon} size={font.body} color={colors.positive} /> : null}
      <Text style={{ color: colors.text, fontSize: font.small, fontWeight: "600" }}>{text}</Text>
    </View>
  );

  const button = (label: string, onPress: () => void, filled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: space.xxl + space.lg,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        backgroundColor: filled ? colors.accent : colors.surface,
        borderWidth: filled ? 0 : 1,
        borderColor: colors.border,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Text style={{ color: filled ? colors.accentText : colors.text, fontSize: font.body, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );

  const body = moment ? (
    <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {pill(`${moment.habit.emoji} ${moment.habit.name} · done today`, colors.tints[moment.habit.tint])}
        {moment.weeklyTarget !== null
          ? pill(`Weekly goal reached · ${moment.weeklyTarget} of ${moment.weeklyTarget}`, colors.surfaceAlt, "checkmark-circle")
          : null}
      </View>
      <Text style={{ color: colors.text, fontSize: font.title, fontWeight: "600", lineHeight: font.title * 1.3 }}>
        {moment.line}
      </Text>
      {moment.question !== null ? (
        <>
          <Text testID="journal-question" style={{ color: colors.textMuted, fontSize: font.body, lineHeight: font.body * 1.4 }}>
            {moment.question}
          </Text>
          <View style={{ flexDirection: "row", gap: space.md, marginTop: space.sm }}>
            {button("Not now", onClose, false)}
            {button("Write about it", () => onWrite(moment), true)}
          </View>
        </>
      ) : null}
    </>
  ) : null;

  return (
    <Sheet visible={moment !== null} onClose={onClose}>
      {quiet ? (
        // Nothing to answer: a tap anywhere on the sheet closes it.
        <Pressable accessibilityRole="button" accessibilityHint="Closes this note" onPress={onClose} style={{ gap: space.md }}>
          {body}
        </Pressable>
      ) : (
        body
      )}
    </Sheet>
  );
}
