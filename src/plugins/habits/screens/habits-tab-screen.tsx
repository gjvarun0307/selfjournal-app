import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Pressable, ScrollView, Text, View } from "react-native";

import { useEnabledPlugins, usePluginContext } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { useToday } from "@/core/days/use-today";
import { newEntryHref } from "@/core/entry-links";
import { sheetBehindProps } from "@/core/ui/sheet";
import type { AppSettings } from "@/core/settings/app-settings";
import { useTheme } from "@/theme/use-theme";

import { chooseCelebration } from "../celebration";
import type { CheckResult } from "../habits-service";
import { anniversaryLine, firstLine, milestoneLine, nextLine, STARTED_TODAY_LINES, welcomeBackLine } from "../messages";
import { isPausedOn, rowMeta, todayView, type TodayView } from "../schedule";
import type { Habit } from "../types";
import { useHabits, useHabitsVersion } from "../use-habits";
import { HabitRow } from "./habit-row";
import { StartingSheet, type StartingMoment } from "./starting-sheet";
import { TickSheet, type TickMoment } from "./tick-sheet";

export const NO_HABITS_COPY = "Nothing to track yet. Start with something small.";
export const ALL_DONE_COPY = "That's everything for today.";

/** "Tuesday, 17 November" in the device's locale. */
export function longDate(day: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

function parseShown(raw: string | null): string[] {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** The one warm line for this tick. An anniversary is remembered so it shows only once. */
async function celebrationLine(h: Habit, r: CheckResult, day: DayKey, settings: AppSettings): Promise<string> {
  const key = `anniv.${h.id}`;
  const shown = parseShown(await settings.get(key));
  const c = chooseCelebration({
    totalDays: r.totalDays,
    startedOn: h.startedOn,
    today: day,
    previousCheckDay: r.previousCheckDay,
    pausedDaysBetween: r.pausedDaysBetween,
    frequency: h.frequency,
    shownAnniversaries: shown,
  });
  switch (c.kind) {
    case "milestone":
      return milestoneLine(c.days, h);
    case "anniversary":
      await settings.set(key, JSON.stringify([...shown, c.key]));
      return anniversaryLine(c.key, h);
    case "first":
      return firstLine(h);
    case "welcomeBack":
      return welcomeBackLine(h);
    default:
      return nextLine("encourage", h, settings);
  }
}

interface Loaded {
  day: DayKey;
  view: TodayView;
  weekCounts: Map<string, number>;
  hasHabits: boolean;
}

/**
 * `started`: the id of a habit just created (the form sends it as a route param). The tab shows the
 * starting prompt for it once (only with Journal on) and calls `onStartedShown` so the route clears the
 * param.
 */
export function HabitsTabScreen({ started, onStartedShown }: { started?: string; onStartedShown?: () => void } = {}) {
  const { colors, space, radius, font } = useTheme();
  const habits = useHabits();
  const version = useHabitsVersion();
  const ctx = usePluginContext("habits");
  const journalOn = useEnabledPlugins().includes("journal");
  const today = useToday();

  // Re-read the clock (the hour orders the sections) whenever the tab is shown or the app returns.
  const [refresh, setRefresh] = useState(0);
  const bump = useCallback(() => setRefresh((n) => n + 1), []);
  useFocusEffect(bump);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") bump();
    });
    return () => sub.remove();
  }, [bump]);

  const [data, setData] = useState<Loaded | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const list = await habits.list();
      const done = await habits.doneOn(today);
      const paused = new Set<string>();
      const weekCounts = new Map<string, number>();
      for (const h of list) {
        if (isPausedOn(await habits.pauses(h.id), today)) paused.add(h.id);
        if (h.frequency.kind === "weekly") weekCounts.set(h.id, await habits.weekCount(h.id, today));
      }
      const view = todayView({
        habits: list,
        doneToday: done,
        pausedToday: paused,
        weekCounts,
        today,
        hour: new Date().getHours(),
      });
      if (live) setData({ day: today, view, weekCounts, hasHabits: list.length > 0 });
    })().catch((e: unknown) => console.warn("[Habits] couldn't load today's list", e));
    return () => {
      live = false;
    };
  }, [habits, version, today, refresh]);

  // One action at a time: a second press while a tick is in flight is ignored (one check, one sheet).
  const busy = useRef(false);
  const [ticking, setTicking] = useState<string | null>(null);
  const [moment, setMoment] = useState<TickMoment | null>(null);

  const tick = async (h: Habit, day: DayKey) => {
    if (busy.current) return;
    busy.current = true;
    setTicking(h.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    try {
      const r = await habits.check(h.id, day);
      if (!r.added) return;
      const line = await celebrationLine(h, r, day, ctx.settings);
      const ask = journalOn && (await habits.linkedEntries(h.id, day, day)).length === 0;
      const question = ask ? await nextLine("journalQuestion", h, ctx.settings) : null;
      const weeklyTarget = r.weekReached && h.frequency.kind === "weekly" ? h.frequency.target : null;
      setMoment({ habit: h, day, weeklyTarget, line, question });
    } catch (e) {
      console.warn("[Habits] couldn't mark done", e);
    } finally {
      busy.current = false;
      setTicking(null);
    }
  };

  const untick = async (h: Habit, day: DayKey) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await habits.uncheck(h.id, day);
    } catch (e) {
      console.warn("[Habits] couldn't unmark", e);
    } finally {
      busy.current = false;
    }
  };

  const write = (m: TickMoment) => {
    setMoment(null);
    router.push(
      newEntryHref({
        typeId: "habits.win",
        day: m.day,
        prefill: { habit: m.habit.name },
        link: { pluginId: "habits", refId: m.habit.id, label: m.habit.name, emoji: m.habit.emoji },
        prompt: m.question ?? undefined,
        returnTo: "/habits",
      }),
    );
  };

  // The starting prompt: each new habit's id is asked about once, even if the param lingers a render.
  const askedAbout = useRef(new Set<string>());
  const shownRef = useRef(onStartedShown);
  shownRef.current = onStartedShown;
  const [starting, setStarting] = useState<StartingMoment | null>(null);
  // Only unmounting cancels the load: the route clears `started` right away, and that must not.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!started || askedAbout.current.has(started)) return;
    askedAbout.current.add(started);
    shownRef.current?.();
    if (!journalOn) return;
    (async () => {
      const h = await habits.get(started);
      if (!h) return;
      const skip = h.startedOn === today ? [] : STARTED_TODAY_LINES;
      const prompt = await nextLine("starting", h, ctx.settings, Math.random, skip);
      if (mounted.current) setStarting({ habit: h, prompt });
    })().catch((e: unknown) => console.warn("[Habits] couldn't show the starting prompt", e));
  }, [started, journalOn, habits, ctx.settings, today]);

  const writeStarting = (m: StartingMoment) => {
    setStarting(null);
    router.push(
      newEntryHref({
        typeId: "habits.win",
        day: today,
        prefill: { habit: m.habit.name },
        link: { pluginId: "habits", refId: m.habit.id, label: m.habit.name, emoji: m.habit.emoji },
        prompt: m.prompt,
        returnTo: `/habits/${m.habit.id}`,
      }),
    );
  };

  const open = (h: Habit) => router.push({ pathname: "/habits/[id]", params: { id: h.id } });
  const newHabit = () => router.push("/habits/new");

  const row = (h: Habit, opts: { faded?: boolean; done?: boolean }) => {
    const day = data!.day;
    return (
      <HabitRow
        key={h.id}
        habit={h}
        meta={rowMeta(h, data!.weekCounts.get(h.id) ?? 0)}
        faded={opts.faded}
        done={opts.done || ticking === h.id}
        onToggle={() => (opts.done ? untick(h, day) : tick(h, day))}
        onOpen={() => open(h)}
      />
    );
  };

  const newHabitButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="New habit"
      onPress={newHabit}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        minHeight: space.xxl + space.lg,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        backgroundColor: colors.accent,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Ionicons name="add" size={space.xl} color={colors.accentText} />
      <Text style={{ color: colors.accentText, fontSize: font.body, fontWeight: "600" }}>New habit</Text>
    </Pressable>
  );

  const sectionTitle = (title: string) => (
    <Text
      testID="section-title"
      accessibilityRole="header"
      style={{
        color: colors.textMuted,
        fontSize: font.small,
        fontWeight: "600",
        paddingHorizontal: space.lg,
        paddingTop: space.lg,
        paddingBottom: space.xs,
      }}
    >
      {title}
    </Text>
  );

  const calm = (text: string) => (
    <Text
      style={{
        color: colors.textMuted,
        fontSize: font.body,
        textAlign: "center",
        paddingHorizontal: space.xl,
        paddingVertical: space.xl,
      }}
    >
      {text}
    </Text>
  );

  const view = data?.view;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        testID="habits-list"
        {...sheetBehindProps(moment !== null || starting !== null)}
        contentContainerStyle={{ paddingBottom: space.xxl }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: space.md,
            paddingHorizontal: space.lg,
            paddingTop: space.md,
          }}
        >
          <Text accessibilityRole="header" style={{ flex: 1, color: colors.text, fontSize: font.title, fontWeight: "600" }}>
            {longDate(data?.day ?? today)}
          </Text>
          {newHabitButton}
        </View>

        {!data || !view ? null : !data.hasHabits ? (
          <View style={{ alignItems: "center", gap: space.md, paddingTop: space.xxl }}>
            {calm(NO_HABITS_COPY)}
            {newHabitButton}
          </View>
        ) : (
          <>
            {view.sections.map((s) => (
              <View key={s.key}>
                {sectionTitle(s.title)}
                {s.habits.map((h) => row(h, { faded: s.key === "later" }))}
              </View>
            ))}
            {view.sections.length === 0 ? calm(ALL_DONE_COPY) : null}
            <Fold title={`Done today (${view.done.length})`} hidden={view.done.length === 0}>
              {view.done.map((h) => row(h, { done: true }))}
            </Fold>
            <Fold title={`Not planned today (${view.notPlanned.length})`} hidden={view.notPlanned.length === 0}>
              {view.notPlanned.map((h) => row(h, {}))}
            </Fold>
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push("/habits/all")}
              style={{ alignSelf: "center", minHeight: space.xxl + space.lg, justifyContent: "center", paddingHorizontal: space.lg, marginTop: space.lg }}
            >
              <Text style={{ color: colors.accent, fontSize: font.body }}>All habits</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
      <TickSheet moment={moment} onClose={() => setMoment(null)} onWrite={write} />
      <StartingSheet moment={starting} today={today} onClose={() => setStarting(null)} onWrite={writeStarting} />
    </View>
  );
}

/** A collapsed-by-default group at the bottom of the list. One tap opens it. */
function Fold({ title, hidden, children }: { title: string; hidden: boolean; children: ReactNode }) {
  const { colors, space, font } = useTheme();
  const [open, setOpen] = useState(false);
  if (hidden) return null;
  return (
    <View style={{ marginTop: space.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: space.sm,
          minHeight: space.xxl + space.lg,
          paddingHorizontal: space.lg,
        }}
      >
        <Text style={{ color: colors.textMuted, fontSize: font.body, fontWeight: "600" }}>{title}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={font.body} color={colors.textMuted} />
      </Pressable>
      {open ? children : null}
    </View>
  );
}
