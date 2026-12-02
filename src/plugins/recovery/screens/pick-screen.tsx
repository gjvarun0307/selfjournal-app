import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import type { DayKey } from "@/core/days/days";
import { newEntryHref } from "@/core/entry-links";
import { useTheme } from "@/theme/use-theme";

import type { Behaviour } from "../types";
import { useRecovery } from "../use-recovery";
import { behaviourLink } from "./slip-sheet";

export const PICK_QUESTION = "Which part of your recovery is this about?";
export const NOT_ONE = "Not about one in particular";

/**
 * Where Journal's Add entry starts a Recovery note or Slip reflection (`/recovery/pick?typeId=&day=`): pick
 * the behaviour it's about, or none, and this screen is replaced by Journal's editor. With no active
 * behaviours there is nothing to ask, so it goes straight to the editor.
 */
export function PickScreen({ typeId, day }: { typeId: string; day: DayKey }) {
  const { colors, space, radius, font } = useTheme();
  const recovery = useRecovery();
  const [list, setList] = useState<Behaviour[] | null>(null);

  useEffect(() => {
    let live = true;
    recovery
      .list()
      .then((active) => {
        if (!live) return;
        if (active.length === 0) router.replace(newEntryHref({ typeId, day }));
        else setList(active);
      })
      .catch((e: unknown) => console.warn("[Recovery] couldn't load the behaviours", e));
    return () => {
      live = false;
    };
  }, [recovery, typeId, day]);

  if (!list) return <View style={{ flex: 1, backgroundColor: colors.background }} />;

  const row = (key: string, label: string, emoji: string | null, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        minHeight: space.xxl + space.lg,
        padding: space.md,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
      })}
    >
      {emoji ? (
        <Text allowFontScaling={false} style={{ fontSize: font.title, color: colors.text }}>
          {emoji}
        </Text>
      ) : null}
      <Text
        style={{
          flex: 1,
          color: emoji ? colors.text : colors.textMuted,
          fontSize: font.body,
          fontWeight: emoji ? "600" : "400",
        }}
      >
        {label}
      </Text>
      <Ionicons name="chevron-forward" size={space.lg + space.xs} color={colors.textMuted} />
    </Pressable>
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: space.xxl }}
    >
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600", paddingBottom: space.sm }}>
        {PICK_QUESTION}
      </Text>
      {list.map((b) =>
        row(b.id, b.name, b.emoji, () => router.replace(newEntryHref({ typeId, day, link: behaviourLink(b) }))),
      )}
      {row("none", NOT_ONE, null, () => router.replace(newEntryHref({ typeId, day })))}
    </ScrollView>
  );
}
