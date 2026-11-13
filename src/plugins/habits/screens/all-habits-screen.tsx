import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useToday } from "@/core/days/use-today";
import { useTheme } from "@/theme/use-theme";

import { isPausedOn, rowMeta } from "../schedule";
import type { Habit } from "../types";
import { useHabits, useHabitsVersion } from "../use-habits";
import { HabitAvatar } from "./habit-avatar";

export const NO_HABITS_COPY = "No habits yet.";

/** Every habit: Active first (paused ones tagged "Paused"), then Archived. A row opens the habit's page. */
export function AllHabitsScreen() {
  const { colors, space, radius, font } = useTheme();
  const habits = useHabits();
  const version = useHabitsVersion();
  const today = useToday();
  const [data, setData] = useState<{ list: Habit[]; paused: Set<string> } | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const list = await habits.list({ includeArchived: true });
      const paused = new Set<string>();
      for (const h of list) if (isPausedOn(await habits.pauses(h.id), today)) paused.add(h.id);
      if (live) setData({ list, paused });
    })().catch((e: unknown) => console.warn("[Habits] couldn't load all habits", e));
    return () => {
      live = false;
    };
  }, [habits, version, today]);

  const row = (h: Habit) => {
    const paused = h.archivedAt === null && data!.paused.has(h.id);
    const meta = h.frequency.kind === "weekly" ? `${h.frequency.target} × a week` : rowMeta(h, 0);
    return (
      <Pressable
        key={h.id}
        accessibilityRole="button"
        accessibilityLabel={paused ? `${h.name}, paused` : h.name}
        accessibilityHint="Opens this habit"
        onPress={() => router.push({ pathname: "/habits/[id]", params: { id: h.id } })}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: space.md,
          minHeight: space.xxl + space.lg,
          paddingHorizontal: space.lg,
          paddingVertical: space.sm,
          backgroundColor: pressed ? colors.surfaceAlt : colors.background,
        })}
      >
        <HabitAvatar emoji={h.emoji} tint={h.tint} size={space.xxl + space.sm} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>{h.name}</Text>
          <Text style={{ color: colors.textMuted, fontSize: font.small }}>{meta}</Text>
        </View>
        {paused ? (
          <View style={{ paddingHorizontal: space.sm, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt }}>
            <Text style={{ color: colors.textMuted, fontSize: font.small, fontWeight: "600" }}>Paused</Text>
          </View>
        ) : null}
        <Ionicons name="chevron-forward" size={space.lg + space.xs} color={colors.textMuted} />
      </Pressable>
    );
  };

  const title = (text: string) => (
    <Text
      accessibilityRole="header"
      style={{ color: colors.textMuted, fontSize: font.small, fontWeight: "600", paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xs }}
    >
      {text}
    </Text>
  );

  const active = data?.list.filter((h) => h.archivedAt === null) ?? [];
  const archived = data?.list.filter((h) => h.archivedAt !== null) ?? [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom: space.xxl }}
    >
      {data && data.list.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center", padding: space.xl }}>{NO_HABITS_COPY}</Text>
      ) : null}
      {active.length > 0 ? (
        <>
          {title("Active")}
          {active.map(row)}
        </>
      ) : null}
      {archived.length > 0 ? (
        <>
          {title("Archived")}
          {archived.map(row)}
        </>
      ) : null}
    </ScrollView>
  );
}
