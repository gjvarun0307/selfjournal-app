import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { dayKey, weekday, type DayKey } from "@/core/days/days";
import { useTheme } from "@/theme/use-theme";

/** What one calendar day shows. `entryId` is the newest linked journal entry that day. */
export interface DayMark {
  done: boolean;
  entryId: string | null;
  paused: boolean;
}

export interface CalendarMonth {
  year: number;
  /** 1 = January. */
  month: number;
}

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "Nov 3", with the year when it isn't `today`'s. */
export function shortDate(day: DayKey, today: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  const text = `${MONTH_NAMES[m - 1].slice(0, 3)} ${d}`;
  return y === Number(today.slice(0, 4)) ? text : `${text}, ${y}`;
}

export function monthTitle(m: CalendarMonth): string {
  return `${MONTH_NAMES[m.month - 1]} ${m.year}`;
}

/** Every day of the month, first to last. */
export function daysOfMonth(m: CalendarMonth): DayKey[] {
  const last = new Date(m.year, m.month, 0).getDate();
  return Array.from({ length: last }, (_, i) => dayKey(new Date(m.year, m.month - 1, i + 1)));
}

const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * One month of a habit, Monday first. A green dot is done, a blue dot is done with a journal entry,
 * a blue ring is an entry on a day that isn't ticked. Paused days are hatched and faded; their dots
 * still show. Future days can't be pressed. With Journal off, entries are left out entirely.
 */
export function HabitCalendar({
  month,
  days,
  today,
  journalOn = true,
  onPressDay,
  onLongPressDay,
}: {
  month: CalendarMonth;
  days: Map<DayKey, DayMark>;
  today: DayKey;
  journalOn?: boolean;
  onPressDay: (day: DayKey) => void;
  onLongPressDay: (day: DayKey) => void;
}) {
  const { colors, space, font } = useTheme();
  const all = daysOfMonth(month);
  const blanks = weekday(all[0]) - 1;
  const cellHeight = space.xxl + space.lg; // 48 dp
  const face = space.xxl + space.xs; // 36 dp
  const dot = space.sm - 2; // 6 dp

  const label = (day: DayKey, mark: DayMark | undefined) => {
    const parts = [`${MONTH_NAMES[month.month - 1]} ${Number(day.slice(8))}`];
    const entry = journalOn && mark?.entryId != null;
    if (mark?.done) parts.push("done");
    if (entry) parts.push("has a journal entry");
    if (mark?.paused) parts.push("paused");
    if (day === today) parts.push("today");
    return parts.join(", ");
  };

  const marker = (mark: DayMark | undefined) => {
    const entry = journalOn && mark?.entryId != null;
    if (mark?.done) {
      return <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: entry ? colors.accent : colors.positive }} />;
    }
    if (entry) {
      return <View style={{ width: dot, height: dot, borderRadius: dot / 2, borderWidth: 1.5, borderColor: colors.accent }} />;
    }
    return <View style={{ width: dot, height: dot }} />;
  };

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: "row" }} importantForAccessibility="no-hide-descendants" accessible={false}>
        {WEEKDAY_LETTERS.map((l, i) => (
          <Text key={i} style={{ width: `${100 / 7}%`, textAlign: "center", color: colors.textMuted, fontSize: font.small }}>
            {l}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {Array.from({ length: blanks }, (_, i) => (
          <View key={`blank-${i}`} style={{ width: `${100 / 7}%`, height: cellHeight }} />
        ))}
        {all.map((day) => {
          const mark = days.get(day);
          const future = day > today;
          const isToday = day === today;
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityLabel={label(day, mark)}
              accessibilityState={{ disabled: future }}
              disabled={future}
              onPress={() => onPressDay(day)}
              onLongPress={() => onLongPressDay(day)}
              style={({ pressed }) => ({
                width: `${100 / 7}%`,
                height: cellHeight,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View
                style={{
                  width: face,
                  height: face,
                  borderRadius: face / 2,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 2,
                  overflow: "hidden",
                  borderWidth: isToday ? 1.5 : 0,
                  borderColor: colors.accent,
                }}
              >
                {mark?.paused ? <Hatch /> : null}
                <Text
                  style={{
                    color: future ? colors.textMuted : colors.text,
                    fontSize: font.small,
                    fontWeight: isToday ? "700" : "400",
                    opacity: mark?.paused || future ? 0.5 : 1,
                  }}
                >
                  {Number(day.slice(8))}
                </Text>
                {marker(mark)}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Legend journalOn={journalOn} />
    </View>
  );
}

/** Thin diagonal lines on `surfaceAlt`, filling the parent. */
function Hatch() {
  const { colors } = useTheme();
  return (
    <View
      testID="hatch"
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.surfaceAlt, overflow: "hidden" }]}
    >
      {Array.from({ length: 14 }, (_, i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: "-50%",
            width: "200%",
            top: -24 + i * 6,
            height: 1,
            backgroundColor: colors.border,
            transform: [{ rotate: "-45deg" }],
          }}
        />
      ))}
    </View>
  );
}

function Legend({ journalOn }: { journalOn: boolean }) {
  const { colors, space, font } = useTheme();
  const dot = space.sm;
  const item = (key: string, swatch: ReactNode, text: string) => (
    <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
      {swatch}
      <Text style={{ color: colors.textMuted, fontSize: font.small }}>{text}</Text>
    </View>
  );
  const filled = (color: string) => <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }} />;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: space.lg, rowGap: space.xs, paddingTop: space.xs }}>
      {item("done", filled(colors.positive), "Done")}
      {journalOn ? item("done-entry", filled(colors.accent), "Done, with a journal entry") : null}
      {journalOn
        ? item(
            "entry",
            <View style={{ width: dot, height: dot, borderRadius: dot / 2, borderWidth: 1.5, borderColor: colors.accent }} />,
            "Journal entry",
          )
        : null}
      {item(
        "paused",
        <View style={{ width: space.md, height: space.md, borderRadius: space.xs, overflow: "hidden" }}>
          <Hatch />
        </View>,
        "Paused",
      )}
    </View>
  );
}
