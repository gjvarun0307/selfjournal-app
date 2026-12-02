import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { shortDate } from "@/core/days/format";
import { useToday } from "@/core/days/use-today";
import type { Tier } from "@/core/rewards/types";
import { useTheme } from "@/theme/use-theme";

import type { Unlock } from "../gamification-service";
import { useGamification, useGamificationVersion } from "../use-gamification";

const RECENT = 3;
export const NO_TROPHIES_COPY = "Your first trophy is close.";

export function tierLabel(tier: Tier): string {
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

interface Loaded {
  summary: { xp: number; level: number; floor: number; next: number };
  unlocks: Unlock[];
}

/** The Me tab's Gamification section: level, XP to the next level, recent trophies and the way into the trophy case. */
export function GamificationMeSection() {
  const gamification = useGamification();
  const version = useGamificationVersion();
  const today = useToday();
  const { colors, space, radius, font } = useTheme();
  const [data, setData] = useState<Loaded | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([gamification.summary(), gamification.unlocks()]).then(
      ([summary, unlocks]) => live && setData({ summary, unlocks }),
      (e: unknown) => console.warn("[Gamification] couldn't load the Me section", e),
    );
    return () => {
      live = false;
    };
  }, [gamification, version]);

  // Local reads are quick: show nothing rather than a flash of "no trophies" before the first load.
  if (!data) return null;

  const { xp, level, floor, next } = data.summary;
  const into = xp - floor;
  const span = next - floor;
  const recent = data.unlocks.slice(0, RECENT);
  const caseTitle = `Trophy case · ${data.unlocks.length} earned`;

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
      <View style={{ padding: space.lg, gap: space.sm }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
          {`Level ${level}`}
        </Text>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`Level ${level} progress`}
          accessibilityValue={{ min: 0, max: span, now: into }}
          style={{ height: space.sm, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}
        >
          <View
            style={{
              width: `${Math.min(100, (into / span) * 100)}%`,
              height: "100%",
              borderRadius: radius.pill,
              backgroundColor: colors.accent,
            }}
          />
        </View>
        <Text style={{ color: colors.textMuted, fontSize: font.small, fontVariant: ["tabular-nums"] }}>
          {`${into} / ${span} XP to level ${level + 1}`}
        </Text>
      </View>

      <View style={{ borderTopWidth: 1, borderTopColor: colors.border, padding: space.lg, gap: space.md }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>
          Recent trophies
        </Text>
        {recent.length === 0 ? (
          <Text style={{ color: colors.textMuted, fontSize: font.body }}>{NO_TROPHIES_COPY}</Text>
        ) : (
          recent.map((u) => {
            const tier = tierLabel(u.tier);
            const date = shortDate(u.day, today);
            return (
              <View
                key={u.achievementId}
                accessible
                accessibilityLabel={`${u.title}, ${tier}, ${date}`}
                style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}
              >
                <Text style={{ fontSize: font.body }}>{u.icon}</Text>
                <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.sm }}>
                  <Text style={{ color: colors.text, fontSize: font.body }}>{u.title}</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
                    <View
                      style={{ width: space.sm, height: space.sm, borderRadius: radius.pill, backgroundColor: colors.tiers[u.tier] }}
                    />
                    <Text style={{ color: colors.textMuted, fontSize: font.small }}>{tier}</Text>
                  </View>
                </View>
                <Text style={{ color: colors.textMuted, fontSize: font.small }}>{date}</Text>
              </View>
            );
          })
        )}
      </View>

      <Pressable
        onPress={() => router.push("/gamification/trophies")}
        accessibilityRole="button"
        accessibilityLabel={caseTitle}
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
        <Ionicons name="trophy-outline" size={22} color={colors.accent} />
        <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{caseTitle}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}
