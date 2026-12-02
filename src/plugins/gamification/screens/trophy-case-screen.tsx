import { useEffect, useState } from "react";
import { SectionList, Text, View } from "react-native";

import { MONTH_NAMES, shortDate } from "@/core/days/format";
import type { DayKey } from "@/core/days/days";
import { useToday } from "@/core/days/use-today";
import { useTheme } from "@/theme/use-theme";

import type { TrophyGroup, TrophyRow } from "../gamification-service";
import { useGamification, useGamificationVersion } from "../use-gamification";
import { tierLabel } from "./me-section";

export const TURNED_OFF_NOTE = "Turned off in Plugins";

export function hiddenCopy(n: number): string {
  return n === 1 ? "1 hidden trophy" : `${n} hidden trophies`;
}

function longDate(day: DayKey, today: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  const text = `${MONTH_NAMES[m - 1]} ${d}`;
  return y === Number(today.slice(0, 4)) ? text : `${text}, ${y}`;
}

/** Whole-number progress, never past the target; null unless a locked trophy counts beyond one. */
function progressOf(t: TrophyRow): { best: number; target: number } | null {
  if (t.unlocked || !t.progress || t.progress.target <= 1) return null;
  return { best: Math.min(Math.floor(t.progress.best), t.progress.target), target: t.progress.target };
}

function headerCopy(g: TrophyGroup): string {
  return g.enabled ? `${g.pluginName} · ${g.earned} of ${g.total}` : `${g.pluginName} · ${g.earned} earned`;
}

interface Section {
  group: TrophyGroup;
  data: TrophyRow[];
}

function TrophyLine({ trophy, today }: { trophy: TrophyRow; today: DayKey }) {
  const { colors, space, radius, font } = useTheme();
  const tier = trophy.tier;
  const tierText = tierLabel(tier);
  const progress = progressOf(trophy);
  const earned = trophy.unlocked;
  const label = earned
    ? `${trophy.title}, ${tier}, earned ${longDate(earned.day, today)}`
    : progress
      ? `${trophy.title}, ${tier}, ${progress.best} of ${progress.target}`
      : `${trophy.title}, ${tier}, locked`;
  const note = earned ? `Earned ${shortDate(earned.day, today)}` : progress ? `${progress.best} / ${progress.target}` : null;

  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ flexDirection: "row", gap: space.md, paddingVertical: space.sm }}
    >
      {/* Locked: only the icon and the tier dot dim, so the text keeps its contrast. */}
      <Text style={{ fontSize: font.title, opacity: earned ? 1 : 0.6 }}>{trophy.icon}</Text>
      <View style={{ flex: 1, gap: space.xs }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.sm }}>
          <Text style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>{trophy.title}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
            <View style={{ width: space.sm, height: space.sm, borderRadius: radius.pill, backgroundColor: colors.tiers[tier], opacity: earned ? 1 : 0.6 }} />
            <Text style={{ color: colors.textMuted, fontSize: font.small }}>{tierText}</Text>
          </View>
        </View>
        <Text style={{ color: colors.textMuted, fontSize: font.small }}>{trophy.description}</Text>
        {note ? (
          <Text style={{ color: colors.textMuted, fontSize: font.small, fontVariant: ["tabular-nums"] }}>{note}</Text>
        ) : null}
      </View>
    </View>
  );
}

/** Every plugin's trophies, grouped: earned with their date, locked with progress, hidden ones only counted. */
export function TrophyCaseScreen() {
  const gamification = useGamification();
  const version = useGamificationVersion();
  const today = useToday();
  const { colors, space, font } = useTheme();
  const [groups, setGroups] = useState<TrophyGroup[] | null>(null);

  useEffect(() => {
    let live = true;
    gamification.trophyCase().then(
      (g) => live && setGroups(g),
      (e: unknown) => console.warn("[Gamification] couldn't load the trophy case", e),
    );
    return () => {
      live = false;
    };
  }, [gamification, version]);

  if (!groups) return null;

  const sections: Section[] = groups.map((group) => ({ group, data: group.trophies }));

  return (
    <SectionList<TrophyRow, Section>
      sections={sections}
      keyExtractor={(t) => t.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.lg, gap: space.xs }}
      style={{ backgroundColor: colors.background }}
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) => (
        <View style={{ paddingTop: space.lg, gap: space.xs }}>
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>
            {headerCopy(section.group)}
          </Text>
          {section.group.enabled ? null : (
            <Text style={{ color: colors.textMuted, fontSize: font.small }}>{TURNED_OFF_NOTE}</Text>
          )}
        </View>
      )}
      renderItem={({ item }) => <TrophyLine trophy={item} today={today} />}
      renderSectionFooter={({ section }) =>
        section.group.enabled && section.group.hiddenLocked > 0 ? (
          <Text style={{ color: colors.textMuted, fontSize: font.small, paddingVertical: space.sm }}>
            {hiddenCopy(section.group.hiddenLocked)}
          </Text>
        ) : null
      }
    />
  );
}
