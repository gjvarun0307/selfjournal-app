import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack } from "expo-router";
import { useContext, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useEnabledPlugins, usePluginContext } from "@/core/app-provider";
import { shiftDay, type DayKey } from "@/core/days/days";
import { useToday } from "@/core/days/use-today";
import { newEntryHref } from "@/core/entry-links";
import { InlineConfirm } from "@/core/ui/inline-confirm";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";

import { nextLine } from "../messages";
import { isPausedOn, rowMeta } from "../schedule";
import type { Habit, Pause, TimeOfDay } from "../types";
import { useHabits, useHabitsVersion } from "../use-habits";
import { DaySheet } from "./day-sheet";
import { HabitAvatar } from "./habit-avatar";
import { daysOfMonth, HabitCalendar, monthTitle, shortDate, type CalendarMonth, type DayMark } from "./habit-calendar";
import { PauseSheet } from "./pause-sheet";

export const HABIT_MISSING_COPY = "This habit isn't here any more.";

const TIME_TEXT: Record<TimeOfDay, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
  any: "Any time",
};

/** The habit's plan in words. A weekly habit shows its target, never this week's count. */
function frequencyText(h: Habit): string {
  const f = h.frequency;
  if (f.kind === "weekly") return f.target === 1 ? "Once a week" : `${f.target} times a week`;
  return rowMeta(h, 0);
}

function monthOf(day: DayKey): CalendarMonth {
  return { year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) };
}
const monthIndex = (m: CalendarMonth) => m.year * 12 + (m.month - 1);
const fromIndex = (i: number): CalendarMonth => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });

interface Loaded {
  habit: Habit;
  totalDays: number;
  weeksReached: number;
  pauses: Pause[];
  marks: Map<DayKey, DayMark>;
  doneToday: boolean;
  linkedToday: boolean;
}

/**
 * A habit's page: header, tiny version and why, the tiles, a month calendar, "Write about today",
 * and Edit / Pause… / Archive / Delete. Nothing here counts or mentions days that weren't done.
 */
export function HabitScreen({ id }: { id: string }) {
  const { colors, space, radius, font } = useTheme();
  const habits = useHabits();
  const version = useHabitsVersion();
  const ctx = usePluginContext("habits");
  const journalOn = useEnabledPlugins().includes("journal");
  const { locked } = useAppLock();
  const today = useToday();
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;

  const [month, setMonth] = useState<CalendarMonth>(() => monthOf(today));
  const [data, setData] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  const [sheetDay, setSheetDay] = useState<DayKey | null>(null);
  const [pausing, setPausing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const habit = await habits.get(id);
      if (!habit) {
        if (live) setMissing(true);
        return;
      }
      const days = daysOfMonth(month);
      const first = days[0];
      const last = days[days.length - 1];
      const pauses = await habits.pauses(id);
      const checks = new Set(await habits.checkDays(id, first, last));
      const newest = new Map<DayKey, string>();
      // Ordered by day, then time: the last one seen for a day is its newest.
      for (const l of await habits.linkedEntries(id, first, last)) newest.set(l.day, l.entryId);
      const marks = new Map<DayKey, DayMark>();
      for (const day of days) {
        const mark = { done: checks.has(day), entryId: newest.get(day) ?? null, paused: isPausedOn(pauses, day) };
        if (mark.done || mark.entryId !== null || mark.paused) marks.set(day, mark);
      }
      const loaded: Loaded = {
        habit,
        totalDays: await habits.totalDays(id),
        weeksReached: await habits.weeksReached(id),
        pauses,
        marks,
        doneToday: (await habits.checkDays(id, today, today)).length > 0,
        linkedToday: (await habits.linkedEntries(id, today, today)).length > 0,
      };
      if (live) {
        setMissing(false);
        setData(loaded);
      }
    })().catch((e: unknown) => console.warn("[Habits] couldn't load the habit", e));
    return () => {
      live = false;
    };
  }, [habits, id, version, today, month]);

  // Sheets and the date dialog close when the app locks (a dialog is its own window, above the lock).
  useEffect(() => {
    if (!locked) return;
    setSheetDay(null);
    setPausing(false);
  }, [locked]);

  /** One write at a time; a quick second press is ignored. */
  const once = async (what: string, action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
    } catch (e) {
      console.warn(`[Habits] couldn't ${what}`, e);
    } finally {
      busy.current = false;
    }
  };

  if (missing) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: space.xl, justifyContent: "center" }}>
        <Stack.Screen options={{ title: "Habit" }} />
        <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center" }}>{HABIT_MISSING_COPY}</Text>
      </View>
    );
  }
  if (!data) {
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  const h = data.habit;
  const link = { pluginId: "habits", refId: h.id, label: h.name, emoji: h.emoji };
  const pausedNow = data.pauses.find((p) => isPausedOn([p], today));
  const minMonth = monthIndex(monthOf(h.startedOn));
  const maxMonth = monthIndex(monthOf(today));
  const shown = monthIndex(month);
  const target = space.xxl + space.lg; // 48 dp

  const write = async (day: DayKey) => {
    const prompt = await nextLine("journalQuestion", h, ctx.settings);
    router.push(
      newEntryHref({
        typeId: "habits.win",
        day,
        prefill: { habit: h.name },
        link,
        prompt,
        returnTo: `/habits/${h.id}`,
      }),
    );
  };

  const pressDay = (day: DayKey) => {
    const entryId = journalOn ? (data.marks.get(day)?.entryId ?? null) : null;
    if (entryId) router.push({ pathname: "/journal/[id]", params: { id: entryId } });
    else setSheetDay(day);
  };

  const resume = (p: Pause) =>
    once("resume", async () => {
      const yesterday = shiftDay(today, -1);
      await habits.removePause(p.id);
      if (p.from <= yesterday) await habits.addPause(h.id, p.from, yesterday);
    });

  const remove = () =>
    once("delete the habit", async () => {
      await habits.remove(h.id);
      router.back();
    });

  const button = (label: string, onPress: () => void, opts: { filled?: boolean; icon?: keyof typeof Ionicons.glyphMap } = {}) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: space.xs,
        minHeight: target,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        backgroundColor: opts.filled ? colors.accent : colors.surface,
        borderWidth: opts.filled ? 0 : 1,
        borderColor: colors.border,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      {opts.icon ? <Ionicons name={opts.icon} size={font.body} color={opts.filled ? colors.accentText : colors.text} /> : null}
      <Text style={{ color: opts.filled ? colors.accentText : colors.text, fontSize: font.body, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );

  const tile = (label: string, value: number) => (
    <View
      accessible
      accessibilityLabel={`${label}, ${value}`}
      style={{
        flex: 1,
        gap: space.xs,
        padding: space.lg,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        backgroundColor: colors.surface,
      }}
    >
      <Text style={{ color: colors.text, fontSize: font.heading, fontWeight: "600" }}>{value}</Text>
      <Text style={{ color: colors.textMuted, fontSize: font.small }}>{label}</Text>
    </View>
  );

  const arrow = (label: string, icon: "chevron-back" | "chevron-forward", off: boolean, step: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() => setMonth(fromIndex(shown + step))}
      style={{ width: target, height: target, alignItems: "center", justifyContent: "center", opacity: off ? 0.3 : 1 }}
    >
      <Ionicons name={icon} size={space.xl} color={colors.text} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: h.name }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl + bottomInset }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.lg }}>
          <HabitAvatar emoji={h.emoji} tint={h.tint} size={space.xxl + space.xl} />
          <View style={{ flex: 1, gap: space.xs }}>
            <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
              {h.name}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: font.small }}>
              {`Since ${shortDate(h.startedOn, today)} · ${frequencyText(h)} · ${TIME_TEXT[h.timeOfDay]}`}
            </Text>
          </View>
        </View>

        {h.tinyVersion ? (
          <Text style={{ color: colors.positive, fontSize: font.body }}>
            {`Tiny version: ${h.tinyVersion}. On busy days, that counts.`}
          </Text>
        ) : null}
        {h.why ? (
          <Text style={{ color: colors.textMuted, fontSize: font.body, lineHeight: font.body * 1.4 }}>{h.why}</Text>
        ) : null}

        {h.archivedAt !== null ? (
          <Text style={{ color: colors.textMuted, fontSize: font.body }}>
            Archived. Everything is kept, and it stays off today&apos;s list.
          </Text>
        ) : null}

        {pausedNow ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: space.md,
              padding: space.md,
              paddingLeft: space.lg,
              borderRadius: radius.lg,
              borderCurve: "continuous",
              backgroundColor: colors.surfaceAlt,
            }}
          >
            <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>
              {`Paused since ${shortDate(pausedNow.from, today)}`}
            </Text>
            {button("Resume", () => void resume(pausedNow))}
          </View>
        ) : null}

        <View style={{ flexDirection: "row", gap: space.md }}>
          {tile("Days done", data.totalDays)}
          {h.frequency.kind === "weekly" ? tile("Weekly goals reached", data.weeksReached) : null}
        </View>

        <View
          style={{
            gap: space.sm,
            padding: space.md,
            borderRadius: radius.lg,
            borderCurve: "continuous",
            backgroundColor: colors.surface,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {arrow("Previous month", "chevron-back", shown <= minMonth, -1)}
            <Text
              accessibilityRole="header"
              style={{ flex: 1, textAlign: "center", color: colors.text, fontSize: font.body, fontWeight: "600" }}
            >
              {monthTitle(month)}
            </Text>
            {arrow("Next month", "chevron-forward", shown >= maxMonth, 1)}
          </View>
          <HabitCalendar
            month={month}
            days={data.marks}
            today={today}
            journalOn={journalOn}
            onPressDay={pressDay}
            onLongPressDay={setSheetDay}
          />
        </View>

        {data.doneToday && journalOn && !data.linkedToday
          ? button("Write about today", () => void write(today), { filled: true, icon: "create-outline" })
          : null}

        {confirmingDelete ? (
          <InlineConfirm
            message={`Delete ${h.name}? Its days and pauses go too. Journal entries about it stay in your journal.`}
            confirmLabel="Delete"
            cancelLabel="Keep it"
            onConfirm={() => void remove()}
            onCancel={() => setConfirmingDelete(false)}
          />
        ) : (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
              {button("Edit", () => router.push({ pathname: "/habits/[id]/edit", params: { id: h.id } }))}
              {button("Pause…", () => setPausing(true))}
              {h.archivedAt === null
                ? button("Archive", () => void once("archive", () => habits.setArchived(h.id, true)))
                : button("Unarchive", () => void once("unarchive", () => habits.setArchived(h.id, false)))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete"
              onPress={() => setConfirmingDelete(true)}
              style={{ alignSelf: "center", minHeight: target, justifyContent: "center", paddingHorizontal: space.lg }}
            >
              <Text style={{ color: colors.textMuted, fontSize: font.body }}>Delete</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <DaySheet
        day={sheetDay}
        mark={sheetDay ? data.marks.get(sheetDay) : undefined}
        journalOn={journalOn}
        onClose={() => setSheetDay(null)}
        onMarkDone={(day) => habits.check(h.id, day).then(() => undefined)}
        onUnmark={async (day) => {
          await habits.uncheck(h.id, day);
          setSheetDay(null);
        }}
        onWrite={(day) => {
          setSheetDay(null);
          void write(day);
        }}
      />
      <PauseSheet
        visible={pausing}
        pauses={data.pauses}
        today={today}
        onClose={() => setPausing(false)}
        onSave={async (from, until) => {
          await habits.addPause(h.id, from, until);
          setPausing(false);
        }}
        onRemove={(pauseId) => habits.removePause(pauseId)}
      />
    </View>
  );
}
