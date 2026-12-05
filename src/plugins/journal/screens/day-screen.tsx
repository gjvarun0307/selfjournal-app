import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";

import { useHost, usePluginContext } from "@/core/app-provider";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";
import { dayLabel, isDayKey, shiftDay, type DayKey } from "@/core/days/days";
import type { JournalEntry } from "../journal-service";
import { expoNotifier } from "@/core/notifications/notifier";
import { askOnce } from "@/core/notifications/reminder-setting";
import { syncReminder } from "../reminder";
import { useJournal } from "../use-journal";
import { useToday } from "@/core/days/use-today";
import { useChanged } from "@/core/ui/use-changed";
import { useCanvas } from "../canvas/use-canvas";
import { CanvasEditor } from "../canvas/screens/canvas-editor";
import { EntryCard } from "./entry-card";

export const EMPTY_DAY_COPY = "Nothing here yet. Add whatever's on your mind.";

/** The route's day if it is a valid day before today; null follows today. */
function pastDay(day: string | undefined, today: DayKey): DayKey | null {
  return day !== undefined && isDayKey(day) && day < today ? day : null;
}

type JournalView = "cards" | "canvas";

export function JournalDayScreen({ initialDay }: { initialDay?: DayKey }) {
  const { colors, space, radius, font } = useTheme();
  const host = useHost();
  const journal = useJournal();
  const today = useToday();
  const ctx = usePluginContext("journal");
  const { locked, withSystemPrompt } = useAppLock();
  const askedRef = useRef(false);

  // Ask about the daily reminder once, the first time the journal opens unlocked.
  useEffect(() => {
    if (locked || askedRef.current) return;
    askedRef.current = true;
    askOnce(ctx.settings, expoNotifier, withSystemPrompt)
      .then(() => syncReminder(ctx.settings, expoNotifier))
      .catch((e) => console.warn("Reminder permission", e));
  }, [ctx, locked, withSystemPrompt]);
  // null = follow today, so the screen moves on when the date rolls over.
  const [picked, setPicked] = useState<DayKey | null>(() => pastDay(initialDay, today));
  // A day from the route (e.g. a link from another screen): a valid past day shows, anything else follows today.
  if (useChanged(initialDay) && initialDay !== undefined && isDayKey(initialDay)) {
    setPicked(pastDay(initialDay, today));
  }
  const day = picked ?? today;
  // A doodle is being drawn: the header sits just above the drawing surface, so it holds still meanwhile.
  const [drawingNow, setDrawingNow] = useState(false);
  if (useChanged(day)) setDrawingNow(false);
  if (useChanged(locked) && locked) setDrawingNow(false);

  // The saved view; null until it loads, so neither body shows before then.
  const canvasService = useCanvas();
  const [view, setViewState] = useState<JournalView | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      canvasService.view().then(
        (v) => live && setViewState(v),
        (e) => {
          // Never leave the day blank: an unreadable choice shows Cards, a later failed reload keeps the shown view.
          console.warn("[Journal] could not read the view", e);
          if (live) setViewState((shown) => shown ?? "cards");
        },
      );
    };
    load();
    const unsubscribe = canvasService.subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [canvasService]);
  const inCanvas = view === "canvas";
  const [loaded, setLoaded] = useState<{ day: DayKey; entries: JournalEntry[] } | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => {
      journal.listDay(day).then(
        (entries) => live && setLoaded({ day, entries }),
        () => undefined,
      );
    };
    load();
    const unsubscribe = journal.subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [journal, day]);

  const goTo = (d: DayKey) => setPicked(d >= today ? null : d);
  const onToday = day === today;
  const holding = drawingNow && inCanvas;
  const entries = loaded?.day === day ? loaded.entries : null;
  const target = space.xxl + space.sm;

  const navButton = (label: string, icon: "chevron-back" | "chevron-forward", onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ width: target, height: target, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.35 : 1 }}
    >
      <Ionicons name={icon} size={space.xl} color={colors.text} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* On a narrow screen the toggle and Today wrap onto a second line, still on the right. */}
      <View
        testID="day-header"
        style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", paddingHorizontal: space.sm, gap: space.xs }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
          {navButton("Previous day", "chevron-back", () => goTo(shiftDay(day, -1)), holding)}
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
            {dayLabel(day, today)}
          </Text>
          {navButton("Next day", "chevron-forward", () => goTo(shiftDay(day, 1)), onToday || holding)}
        </View>
        <View
          testID="day-header-controls"
          style={{ flexDirection: "row", alignItems: "center", gap: space.xs, marginLeft: "auto" }}
        >
          <View style={{ flexDirection: "row", backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, padding: space.xs }}>
            {(["cards", "canvas"] as const).map((v) => (
              <Pressable
                key={v}
                accessibilityRole="tab"
                accessibilityLabel={v === "cards" ? "Cards" : "Canvas"}
                accessibilityState={{ selected: view === v, disabled: holding }}
                disabled={holding}
                onPress={() => {
                  setViewState(v);
                  canvasService.setView(v).catch((e) => console.warn("[Journal] could not save the view", e));
                }}
                style={{
                  paddingHorizontal: space.md,
                  paddingVertical: space.sm,
                  borderRadius: radius.pill,
                  backgroundColor: view === v ? colors.accent : undefined,
                  opacity: holding ? 0.35 : 1,
                }}
              >
                <Text style={{ color: view === v ? colors.accentText : colors.text, fontSize: font.small }}>
                  {v === "cards" ? "Cards" : "Canvas"}
                </Text>
              </Pressable>
            ))}
          </View>
          {!onToday ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Today"
              accessibilityState={{ disabled: holding }}
              disabled={holding}
              onPress={() => setPicked(null)}
              style={{
                paddingHorizontal: space.lg,
                paddingVertical: space.sm,
                borderRadius: radius.pill,
                backgroundColor: colors.surfaceAlt,
                opacity: holding ? 0.35 : 1,
              }}
            >
              <Text style={{ color: colors.text, fontSize: font.small }}>Today</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {view === null ? null : inCanvas ? (
        <CanvasEditor day={day} onDrawingChange={setDrawingNow} />
      ) : (
        <>
          <FlatList
            style={{ flex: 1 }}
            data={entries ?? []}
            keyExtractor={(e) => e.id}
            contentContainerStyle={{ padding: space.lg, gap: space.md, flexGrow: 1 }}
            renderItem={({ item }) => <EntryCard entry={item} type={host.entryType(item.typeId)} onPress={() => router.push({ pathname: "/journal/[id]", params: { id: item.id } })} />}
            ListEmptyComponent={
              entries ? (
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl }}>
                  <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center" }}>{EMPTY_DAY_COPY}</Text>
                </View>
              ) : undefined
            }
          />

          <View style={{ padding: space.lg }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add entry"
              onPress={() => router.push({ pathname: "/journal/new", params: { day } })}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: space.sm,
                paddingVertical: space.md,
                borderRadius: radius.pill,
                backgroundColor: colors.accent,
              }}
            >
              <Ionicons name="add" size={space.xl} color={colors.accentText} />
              <Text style={{ color: colors.accentText, fontSize: font.body, fontWeight: "600" }}>Add entry</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}
