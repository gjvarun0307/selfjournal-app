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
          {data.list.length > 0 ? NOTHING_TICKED_COPY : NO_HABITS_YET_COPY}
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
