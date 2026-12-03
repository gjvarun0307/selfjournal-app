import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";

import { useToday } from "@/core/days/use-today";
import { useTheme } from "@/theme/use-theme";

import type { StatLevel } from "../lifestats-service";
import { useLifeStats, useLifeStatsVersion } from "../use-lifestats";
import { RadarChart } from "./radar-chart";

const CHART_MAX = 280;

/** The Me tab's Life stats section: the radar, then a row per shown stat. A button at the foot opens Life stats. */
export function LifeStatsMeSection() {
  const lifeStats = useLifeStats();
  const version = useLifeStatsVersion();
  const today = useToday();
  const { colors, space, radius, font } = useTheme();
  const { width } = useWindowDimensions();
  const [levels, setLevels] = useState<StatLevel[] | null>(null);

  useEffect(() => {
    let live = true;
    lifeStats.levels(today).then(
      (l) => live && setLevels(l),
      (e: unknown) => console.warn("[Life stats] couldn't load the Me section", e),
    );
    return () => {
      live = false;
    };
  }, [lifeStats, version, today]);

  if (!levels) return null;
  const size = Math.min(CHART_MAX, width - space.lg * 4);

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.md,
        borderCurve: "continuous",
        borderWidth: 1,
        borderColor: colors.border,
        overflow: "hidden",
      }}
    >
      <View style={{ padding: space.lg, gap: space.md }}>
        <View style={{ gap: space.xs }}>
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
            Life stats
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: font.small }}>
            Grows with what you do, and settles when you rest.
          </Text>
        </View>
        <View style={{ alignItems: "center" }}>
          <RadarChart
            size={size}
            stats={levels.map((s) => ({ label: s.name, emoji: s.emoji, value: s.rank + s.progress }))}
          />
        </View>
        {levels.map((s) => (
          <View
            key={s.id}
            accessible
            accessibilityLabel={`${s.name}, rank ${s.rank}`}
            style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}
          >
            <Text style={{ fontSize: font.body }}>{s.emoji}</Text>
            <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{s.name}</Text>
            <View
              style={{ width: space.xl * 2, height: space.xs, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}
            >
              <View
                style={{ width: `${Math.round(s.progress * 100)}%`, height: "100%", backgroundColor: colors.accent }}
              />
            </View>
            <Text style={{ color: colors.textMuted, fontSize: font.small, fontVariant: ["tabular-nums"], minWidth: space.xl * 2 }}>
              {`Rank ${s.rank}`}
            </Text>
          </View>
        ))}
      </View>
      <Pressable
        onPress={() => router.push("/lifestats")}
        accessibilityRole="button"
        accessibilityLabel="Open Life stats"
        android_ripple={{ color: colors.surfaceAlt }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: space.md,
          padding: space.lg,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>Open Life stats</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}
