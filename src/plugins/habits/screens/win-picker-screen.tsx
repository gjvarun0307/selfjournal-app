import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { usePluginContext } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { newEntryHref } from "@/core/entry-links";
import { useTheme } from "@/theme/use-theme";

import { nextLine } from "../messages";
import type { Habit } from "../types";
import { useHabits } from "../use-habits";
import { HabitAvatar } from "./habit-avatar";

export const NOTHING_TICKED_COPY = "Nothing was ticked that day. Pick any habit:";
export const NO_HABITS_YET_COPY = "There are no habits yet.";
export const NO_HABITS_HINT = "Add one, and you can write about it here.";

/**
 * Where Journal's "Habit win" starts (`/habits/win?day=`): pick the habit the entry is about, then
 * this screen is replaced by Journal's editor with the habit linked.
 */
export function WinPickerScreen({ day }: { day: DayKey }) {
  const { colors, space, radius, font } = useTheme();
  const habits = useHabits();
  const ctx = usePluginContext("habits");
  const [data, setData] = useState<{ ticked: boolean; list: Habit[] } | null>(null);
  const picking = useRef(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const done = await habits.doneOn(day);
      const all = await habits.list({ includeArchived: true });
      const ticked = all.filter((h) => done.has(h.id));
      const next = ticked.length > 0 ? { ticked: true, list: ticked } : { ticked: false, list: all.filter((h) => h.archivedAt === null) };
      if (live) setData(next);
    })().catch((e: unknown) => console.warn("[Habits] couldn't load the habits", e));
    return () => {
      live = false;
    };
  }, [habits, day]);

  const pick = async (h: Habit) => {
    if (picking.current) return;
    picking.current = true;
    try {
      const prompt = await nextLine("journalQuestion", h, ctx.settings);
      router.replace(
        newEntryHref({
          typeId: "habits.win",
          day,
          prefill: { habit: h.name },
          link: { pluginId: "habits", refId: h.id, label: h.name, emoji: h.emoji },
          prompt,
        }),
      );
    } catch (e) {
      console.warn("[Habits] couldn't start the entry", e);
    } finally {
      picking.current = false;
    }
  };

  const pill = (label: string, onPress: () => void, filled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.xs,
        minHeight: space.xxl + space.lg,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        backgroundColor: filled ? colors.accent : colors.surface,
        borderWidth: filled ? 0 : 1,
        borderColor: colors.border,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      {filled ? <Ionicons name="add" size={space.xl} color={colors.accentText} /> : null}
      <Text style={{ color: filled ? colors.accentText : colors.text, fontSize: font.body, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );

  // No active habit to pick: say so calmly and offer the two ways on, never a dead end.
  if (data && data.list.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: space.xl, justifyContent: "center", alignItems: "center", gap: space.md }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600", textAlign: "center" }}>
          {NO_HABITS_YET_COPY}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center", lineHeight: font.body * 1.4 }}>
          {NO_HABITS_HINT}
        </Text>
        <View style={{ gap: space.sm, alignSelf: "stretch", paddingTop: space.md }}>
          {/* Replaces this screen: saving the new habit then lands on the Habits tab. */}
          {pill("New habit", () => router.replace("/habits/new"), true)}
          {pill("Go back", () => router.back(), false)}
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.lg, gap: space.sm }}
    >
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600", paddingBottom: space.sm }}>
        Which habit is this about?
      </Text>
      {data && !data.ticked ? (
        <Text style={{ color: colors.textMuted, fontSize: font.body, paddingBottom: space.sm }}>
          {NOTHING_TICKED_COPY}
        </Text>
      ) : null}
      {data?.list.map((h) => (
        <Pressable
          key={h.id}
          accessibilityRole="button"
          accessibilityLabel={h.name}
          onPress={() => void pick(h)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: space.md,
            padding: space.md,
            borderRadius: radius.lg,
            borderCurve: "continuous",
            backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
          })}
        >
          <HabitAvatar emoji={h.emoji} tint={h.tint} size={space.xxl + space.sm} />
          <Text style={{ flex: 1, color: colors.text, fontSize: font.body, fontWeight: "600" }}>{h.name}</Text>
          <Ionicons name="chevron-forward" size={space.lg + space.xs} color={colors.textMuted} />
        </Pressable>
      ))}
      <View style={{ height: space.xl }} />
    </ScrollView>
  );
}
