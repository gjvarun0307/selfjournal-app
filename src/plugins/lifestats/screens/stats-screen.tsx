import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { useToday } from "@/core/days/use-today";
import { useTheme } from "@/theme/use-theme";

import type { StatLevel } from "../lifestats-service";
import { useLifeStats, useLifeStatsVersion } from "../use-lifestats";

/** The Life stats page: the shown stats and their ranks. */
export function LifeStatsScreen() {
  const lifeStats = useLifeStats();
  const version = useLifeStatsVersion();
  const today = useToday();
  const { colors, space, font } = useTheme();
  const [levels, setLevels] = useState<StatLevel[]>([]);

  useEffect(() => {
    let live = true;
    lifeStats.levels(today).then(
      (l) => live && setLevels(l),
      (e: unknown) => console.warn("[Life stats] couldn't load the stats", e),
    );
    return () => {
      live = false;
    };
  }, [lifeStats, version, today]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: space.lg, gap: space.md }}>
      {levels.map((s) => (
        <View key={s.id} accessible accessibilityLabel={`${s.name}, rank ${s.rank}`} style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <Text style={{ fontSize: font.title }}>{s.emoji}</Text>
          <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{s.name}</Text>
          <Text style={{ color: colors.textMuted, fontSize: font.small }}>{`Rank ${s.rank}`}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
