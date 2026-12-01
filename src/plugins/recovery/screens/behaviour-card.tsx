import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import type { DayKey } from "@/core/days/days";
import { shortDate } from "@/core/days/format";
import { useTheme } from "@/theme/use-theme";

import { formatDayCount, formatWin } from "../format";
import { milestoneLabel } from "../messages";
import { reachedMilestones } from "../milestones";
import type { WinTotal } from "../recovery-service";
import type { Behaviour } from "../types";
import { dayCount } from "../wins";

/** "In recovery since Nov 1 · 31 days". A slip never changes it. */
export function sinceLine(b: Behaviour, today: DayKey): string {
  return `In recovery since ${shortDate(b.startedOn, today)} · ${formatDayCount(dayCount(b.startedOn, today))}`;
}

/** "One week today." on a milestone day reached since the behaviour was added, else null. */
function milestoneTodayLine(b: Behaviour, today: DayKey): string | null {
  const m = reachedMilestones(b.startedOn, today).find((x) => x.day === today && x.day >= b.createdOn);
  return m ? `${milestoneLabel(m.key)} today.` : null;
}

/** One behaviour on the Recovery tab: name, since line, its wins' running totals. Tapping opens its page. */
export function BehaviourCard({ behaviour: b, totals, today }: { behaviour: Behaviour; totals: WinTotal[]; today: DayKey }) {
  const { colors, space, radius, font } = useTheme();
  const totalOf = new Map(totals.map((t) => [t.winId, t.total]));
  const milestone = milestoneTodayLine(b, today);

  return (
    <Pressable
      testID={`behaviour-card-${b.id}`}
      accessibilityRole="button"
      accessibilityHint="Opens this page"
      onPress={() => router.push({ pathname: "/recovery/[id]", params: { id: b.id } })}
      style={({ pressed }) => ({
        marginHorizontal: space.lg,
        padding: space.lg,
        gap: space.xs,
        borderRadius: radius.md,
        borderCurve: "continuous",
        backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      })}
    >
      <Text style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>{`${b.emoji} ${b.name}`}</Text>
      <Text style={{ color: colors.textMuted, fontSize: font.small }}>{sinceLine(b, today)}</Text>
      {b.wins.length > 0 ? (
        <View style={{ gap: space.xs, marginTop: space.xs }}>
          {b.wins.map((w) => (
            <Text key={w.id} style={{ color: colors.text, fontSize: font.body }}>
              {formatWin(w.kind, totalOf.get(w.id) ?? 0, w.unit, w.object)}
            </Text>
          ))}
        </View>
      ) : null}
      {milestone ? (
        <Text style={{ color: colors.positive, fontSize: font.small, fontWeight: "600", marginTop: space.xs }}>
          {milestone}
        </Text>
      ) : null}
    </Pressable>
  );
}
