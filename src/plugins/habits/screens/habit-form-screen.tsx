import Ionicons from "@expo/vector-icons/Ionicons";
import { DatePickerDialog, Host, TimePickerDialog } from "@expo/ui/jetpack-compose";
import { router, useNavigation, usePreventRemove } from "expo-router";
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useEnabledPlugins } from "@/core/app-provider";
import { dayLabel, type DayKey } from "@/core/days/days";
import { useToday } from "@/core/days/use-today";
import type { CardTint } from "@/core/entry-types/types";
import { expoNotifier } from "@/core/notifications/notifier";
import type { Notifier, PermissionState } from "@/core/notifications/types";
import { InlineConfirm } from "@/core/ui/inline-confirm";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";

import { rowMeta } from "../schedule";
import type { Starter } from "../starters";
import type { Frequency, Habit, HabitInput, TimeOfDay, Weekday } from "../types";
import { useHabits } from "../use-habits";
import { EmojiSheet } from "./emoji-sheet";
import { HabitAvatar } from "./habit-avatar";
import { HabitRow } from "./habit-row";
import { StarterPicker } from "./starter-picker";

export const NAME_NEEDED = "This one's needed to save.";
export const DENIED_NOTE = "Notifications are turned off for SelfJournal in your phone's settings.";
export const REMINDER_NOTE = "Reminders never name the habit.";
export const LEAVE_MESSAGE = "Leave without saving?";
export const SAVE_FAILED = "That didn't save just now. Please try again.";

export type FormMode = { kind: "new"; starter?: Starter } | { kind: "edit"; id: string };

type LeaveAction = Parameters<NonNullable<Parameters<typeof usePreventRemove>[1]>>[0]["data"]["action"];

const MAX_NAME = 40;
const TINTS: { tint: CardTint; label: string }[] = [
  { tint: "sage", label: "Sage" },
  { tint: "sky", label: "Sky" },
  { tint: "peach", label: "Peach" },
  { tint: "lilac", label: "Lilac" },
  { tint: "sand", label: "Sand" },
  { tint: "mint", label: "Mint" },
];
const TIMES: { time: TimeOfDay; label: string }[] = [
  { time: "morning", label: "Morning" },
  { time: "afternoon", label: "Afternoon" },
  { time: "evening", label: "Evening" },
  { time: "any", label: "Any time" },
];
const WEEKDAYS: { day: Weekday; label: string }[] = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
  { day: 7, label: "Sun" },
];
/** Where the time dialog opens, by "Usually". */
const FIRST_TIME: Record<TimeOfDay, [number, number]> = {
  morning: [8, 0],
  afternoon: [13, 0],
  evening: [20, 0],
  any: [9, 0],
};

interface FormValues {
  name: string;
  emoji: string;
  freq: Frequency["kind"];
  /** Kept while another "How often" is chosen, so switching back restores it. */
  target: number;
  days: Weekday[];
  timeOfDay: TimeOfDay;
  tinyVersion: string;
  why: string;
  tint: CardTint;
  startedOn: DayKey;
  reminderTimes: string[];
}

function newValues(today: DayKey, starter?: Starter): FormValues {
  const f = starter?.frequency;
  return {
    name: starter?.name ?? "",
    emoji: starter?.emoji ?? "✨",
    freq: f?.kind ?? "daily",
    target: f?.kind === "weekly" ? f.target : 3,
    days: f?.kind === "weekdays" ? f.days : [1, 2, 3, 4, 5],
    timeOfDay: starter?.timeOfDay ?? "any",
    tinyVersion: starter?.tinyVersion ?? "",
    why: "",
    tint: "sage",
    startedOn: today,
    reminderTimes: [],
  };
}

function habitValues(h: Habit): FormValues {
  const f = h.frequency;
  return {
    name: h.name,
    emoji: h.emoji,
    freq: f.kind,
    target: f.kind === "weekly" ? f.target : 3,
    days: f.kind === "weekdays" ? f.days : [1, 2, 3, 4, 5],
    timeOfDay: h.timeOfDay,
    tinyVersion: h.tinyVersion ?? "",
    why: h.why ?? "",
    tint: h.tint,
    startedOn: h.startedOn,
    reminderTimes: h.reminderTimes,
  };
}

function frequencyOf(v: FormValues): Frequency {
  if (v.freq === "weekly") return { kind: "weekly", target: v.target };
  if (v.freq === "weekdays") return { kind: "weekdays", days: [...v.days].sort((a, b) => a - b) };
  return { kind: "daily" };
}

function toInput(v: FormValues): HabitInput {
  const text = (s: string) => (s.trim() === "" ? null : s.trim());
  return {
    name: v.name.trim(),
    emoji: v.emoji,
    tint: v.tint,
    frequency: frequencyOf(v),
    timeOfDay: v.timeOfDay,
    tinyVersion: text(v.tinyVersion),
    why: text(v.why),
    startedOn: v.startedOn,
    reminderTimes: [...v.reminderTimes].sort(),
  };
}

/** The Material date dialog works in UTC days: a day goes in, and comes back, as UTC midnight. */
function utcMidnight(day: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toISOString();
}
function dayFromDialog(date: Date): DayKey {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}
/** `selectableDates` reads the local calendar day of what it's given; noon stays clear of DST edges. */
function localNoon(day: DayKey): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

function atTime(hour: number, minute: number): Date {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return d;
}
function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return atTime(h, m).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}
function uses24Hour(): boolean | undefined {
  try {
    const o = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions();
    if (o.hourCycle) return o.hourCycle === "h23" || o.hourCycle === "h24";
    return o.hour12 === undefined ? undefined : !o.hour12;
  } catch {
    return undefined;
  }
}

/** `/habits/new`: the starter list first, then the form pre-filled from the choice. */
export function NewHabitScreen({ notifier = expoNotifier }: { notifier?: Notifier }) {
  const [choice, setChoice] = useState<{ starter: Starter | null } | null>(null);
  if (!choice) return <StarterPicker onPick={(starter) => setChoice({ starter })} />;
  return <HabitFormScreen mode={{ kind: "new", starter: choice.starter ?? undefined }} notifier={notifier} />;
}

/** Creating or editing a habit. Edit mode loads the habit and its first day done before showing the form. */
export function HabitFormScreen({ mode, notifier = expoNotifier }: { mode: FormMode; notifier?: Notifier }) {
  const { colors, space, font } = useTheme();
  const habits = useHabits();
  const today = useToday();
  const editId = mode.kind === "edit" ? mode.id : null;
  const [loaded, setLoaded] = useState<{ habit: Habit | null; earliest: DayKey | null } | null>(null);

  useEffect(() => {
    if (!editId) return;
    let live = true;
    (async () => {
      const habit = await habits.get(editId);
      const days = habit ? await habits.checkDays(editId, "0000-01-01", "9999-12-31") : [];
      if (live) setLoaded({ habit, earliest: days[0] ?? null });
    })().catch((e: unknown) => console.warn("[Habits] couldn't open the habit", e));
    return () => {
      live = false;
    };
  }, [habits, editId]);

  if (mode.kind === "new") {
    return <HabitForm initial={newValues(today, mode.starter)} maxStarted={today} editId={null} notifier={notifier} />;
  }
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  if (!loaded.habit) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: space.xl }}>
        <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center" }}>
          This habit couldn't be found.
        </Text>
      </View>
    );
  }
  const earliest = loaded.earliest;
  return (
    <HabitForm
      initial={habitValues(loaded.habit)}
      maxStarted={earliest !== null && earliest < today ? earliest : today}
      editId={loaded.habit.id}
      notifier={notifier}
    />
  );
}

function HabitForm({
  initial,
  maxStarted,
  editId,
  notifier,
}: {
  initial: FormValues;
  /** The latest Started allowed: today, or the first day done when that's earlier. */
  maxStarted: DayKey;
  editId: string | null;
  notifier: Notifier;
}) {
  const { colors, space, radius, font } = useTheme();
  const habits = useHabits();
  const navigation = useNavigation();
  const journalOn = useEnabledPlugins().includes("journal");
  const { locked, withSystemPrompt } = useAppLock();
  const today = useToday();
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;

  const [start] = useState(initial);
  const [values, setValues] = useState(initial);
  const [nameNeeded, setNameNeeded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);
  const [pickingTime, setPickingTime] = useState(false);
  const [permission, setPermission] = useState<PermissionState>("undetermined");
  const [leaveAction, setLeaveAction] = useState<LeaveAction | null>(null);
  // Saved or left: nothing left to protect, so the guard must let the next navigation through.
  const [done, setDone] = useState(false);
  const savingRef = useRef(false);

  const changed = JSON.stringify(toInput(values)) !== JSON.stringify(toInput(start));
  const disablePrevention = usePreventRemove(!done && changed, ({ data }) => {
    // A save in flight finishes by navigating itself; ignore back presses meanwhile.
    if (!savingRef.current) setLeaveAction(data.action);
  });

  // The date and time dialogs are their own windows above the lock overlay, so they go when the app locks.
  useEffect(() => {
    if (!locked) return;
    setPickingDate(false);
    setPickingTime(false);
  }, [locked]);

  const refreshPermission = useCallback(
    () => notifier.permission().then(setPermission, () => undefined),
    [notifier],
  );
  useEffect(() => {
    refreshPermission();
    // Back from the phone's settings, the permission may have changed.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") refreshPermission();
    });
    return () => sub.remove();
  }, [refreshPermission]);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setSaveFailed(false);
  };

  const toggleDay = (day: Weekday) =>
    setValues((v) => {
      if (!v.days.includes(day)) return { ...v, days: [...v.days, day] };
      // At least one day stays on.
      return v.days.length > 1 ? { ...v, days: v.days.filter((d) => d !== day) } : v;
    });

  const addTime = async (date: Date) => {
    setPickingTime(false);
    const pad = (n: number) => String(n).padStart(2, "0");
    const hhmm = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    setValues((v) => (v.reminderTimes.includes(hhmm) ? v : { ...v, reminderTimes: [...v.reminderTimes, hhmm].sort() }));
    try {
      if ((await notifier.permission()) !== "granted") await withSystemPrompt(() => notifier.request());
    } catch (e) {
      console.warn("[Habits] couldn't ask for notifications", e);
    }
    await refreshPermission();
  };

  const removeTime = (hhmm: string) =>
    setValues((v) => ({ ...v, reminderTimes: v.reminderTimes.filter((t) => t !== hhmm) }));

  const pickStarted = (date: Date) => {
    setPickingDate(false);
    const day = dayFromDialog(date);
    set("startedOn", day > maxStarted ? maxStarted : day);
  };

  const save = async () => {
    if (savingRef.current || done) return;
    if (values.name.trim() === "") {
      setNameNeeded(true);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveFailed(false);
    let id: string;
    try {
      if (editId) {
        await habits.update(editId, toInput(values));
        id = editId;
      } else {
        id = (await habits.create(toInput(values))).id;
      }
    } catch (e) {
      console.warn("[Habits] couldn't save the habit", e);
      savingRef.current = false;
      setSaving(false);
      setSaveFailed(true);
      return;
    }
    setDone(true);
    disablePrevention();
    if (editId) router.back();
    else if (journalOn) router.dismissTo({ pathname: "/habits", params: { started: id } });
    else router.dismissTo("/habits");
  };

  const leave = () => {
    if (!leaveAction) return;
    setDone(true);
    disablePrevention();
    navigation.dispatch(leaveAction);
  };

  const preview: Habit = {
    id: "preview",
    ...toInput(values),
    name: values.name.trim() || "Your new habit",
    archivedAt: null,
    createdAt: 0,
    updatedAt: 0,
  };
  const previewMeta = [rowMeta(preview, values.target), toInput(values).tinyVersion].filter(Boolean).join(" · ");

  const target = space.xxl + space.lg; // 48 dp

  const label = (text: string) => (
    <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>
      {text}
    </Text>
  );

  const chip = (opts: { testID: string; text: ReactNode; selected: boolean; onPress: () => void; a11y: string }) => (
    <Pressable
      key={opts.testID}
      testID={opts.testID}
      accessibilityRole="radio"
      accessibilityLabel={opts.a11y}
      accessibilityState={{ selected: opts.selected }}
      onPress={opts.onPress}
      style={({ pressed }) => ({
        minHeight: target,
        justifyContent: "center",
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: opts.selected ? colors.accent : colors.border,
        backgroundColor: opts.selected ? colors.accent : colors.surface,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {typeof opts.text === "string" ? (
        <Text style={{ color: opts.selected ? colors.accentText : colors.text, fontSize: font.body }}>{opts.text}</Text>
      ) : (
        opts.text
      )}
    </Pressable>
  );

  const roundButton = (opts: { label: string; icon: "add" | "remove"; disabled: boolean; onPress: () => void }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={opts.label}
      accessibilityState={{ disabled: opts.disabled }}
      disabled={opts.disabled}
      onPress={opts.onPress}
      style={({ pressed }) => ({
        width: target,
        height: target,
        borderRadius: target / 2,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        opacity: opts.disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={opts.icon} size={space.xl} color={colors.text} />
    </Pressable>
  );

  const input = {
    minHeight: target,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    borderRadius: radius.md,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: font.body,
  };

  const quietButton = (text: string, onPress: () => void, icon?: "add") => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        alignSelf: "flex-start",
        minHeight: target,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        backgroundColor: colors.surfaceAlt,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {icon ? <Ionicons name={icon} size={font.body} color={colors.text} /> : null}
      <Text style={{ color: colors.text, fontSize: font.body }}>{text}</Text>
    </Pressable>
  );

  const nameMissing = nameNeeded && values.name.trim() === "";
  const [firstHour, firstMinute] = FIRST_TIME[values.timeOfDay];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: space.xl }}
      >
        {/* Live preview: a look at the row the Habits tab will show. */}
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={{
            paddingVertical: space.sm,
            borderRadius: radius.lg,
            borderCurve: "continuous",
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          <HabitRow habit={preview} meta={previewMeta} onToggle={() => undefined} onOpen={() => undefined} />
        </View>

        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.lg }}>
          <HabitAvatar
            emoji={values.emoji}
            tint={values.tint}
            size={space.xxl * 2}
            onPress={() => setEmojiOpen(true)}
            emojiTestID="form-emoji"
          />
          <View style={{ flex: 1, gap: space.sm }}>
            {label("Name")}
            <TextInput
              accessibilityLabel="Name"
              value={values.name}
              onChangeText={(t) => set("name", t)}
              maxLength={MAX_NAME}
              placeholder="e.g. Piano"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="sentences"
              style={{ ...input, borderColor: nameMissing ? colors.caution : colors.border }}
            />
            {nameMissing ? (
              <Text accessibilityLiveRegion="polite" style={{ color: colors.caution, fontSize: font.small }}>
                {NAME_NEEDED}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={{ gap: space.sm }}>
          {label("How often")}
          <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            {chip({
              testID: "freq-daily",
              text: "Every day",
              a11y: "Every day",
              selected: values.freq === "daily",
              onPress: () => set("freq", "daily"),
            })}
            {chip({
              testID: "freq-weekly",
              text: (
                <Text
                  testID="freq-weekly-label"
                  style={{ color: values.freq === "weekly" ? colors.accentText : colors.text, fontSize: font.body }}
                >
                  {`${values.target} × a week`}
                </Text>
              ),
              a11y: `${values.target} times a week`,
              selected: values.freq === "weekly",
              onPress: () => set("freq", "weekly"),
            })}
            {chip({
              testID: "freq-weekdays",
              text: "Specific days",
              a11y: "Specific days",
              selected: values.freq === "weekdays",
              onPress: () => set("freq", "weekdays"),
            })}
          </View>
          {values.freq === "weekly" ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
              {roundButton({
                label: "One less time a week",
                icon: "remove",
                disabled: values.target <= 1,
                onPress: () => set("target", Math.max(1, values.target - 1)),
              })}
              <Text
                accessibilityLabel={`${values.target} times a week`}
                style={{ color: colors.text, fontSize: font.title, fontWeight: "600", minWidth: space.xxl, textAlign: "center" }}
              >
                {values.target}
              </Text>
              {roundButton({
                label: "One more time a week",
                icon: "add",
                disabled: values.target >= 6,
                onPress: () => set("target", Math.min(6, values.target + 1)),
              })}
            </View>
          ) : null}
          {values.freq === "weekdays" ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
              {WEEKDAYS.map(({ day, label: name }) => {
                const on = values.days.includes(day);
                const last = on && values.days.length === 1;
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="checkbox"
                    accessibilityLabel={name}
                    accessibilityState={{ checked: on, disabled: last }}
                    onPress={() => toggleDay(day)}
                    style={({ pressed }) => ({
                      width: target,
                      height: target,
                      borderRadius: target / 2,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: 1,
                      borderColor: on ? colors.accent : colors.border,
                      backgroundColor: on ? colors.accent : colors.surface,
                      opacity: pressed ? 0.8 : 1,
                    })}
                  >
                    <Text style={{ color: on ? colors.accentText : colors.text, fontSize: font.small, fontWeight: "600" }}>
                      {name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        <View style={{ gap: space.sm }}>
          {label("Usually")}
          <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            {TIMES.map(({ time, label: text }) =>
              chip({
                testID: `time-${time}`,
                text,
                a11y: text,
                selected: values.timeOfDay === time,
                onPress: () => set("timeOfDay", time),
              }),
            )}
          </View>
        </View>

        <View style={{ gap: space.sm }}>
          {label("Tiny version")}
          <Text style={{ color: colors.textMuted, fontSize: font.small }}>The smallest version that still counts.</Text>
          <TextInput
            accessibilityLabel="Tiny version"
            value={values.tinyVersion}
            onChangeText={(t) => set("tinyVersion", t)}
            placeholder="e.g. 5 minutes"
            placeholderTextColor={colors.textMuted}
            style={input}
          />
        </View>

        <View style={{ gap: space.sm }}>
          {label("Why it matters to you")}
          <TextInput
            accessibilityLabel="Why it matters to you"
            value={values.why}
            onChangeText={(t) => set("why", t)}
            multiline
            textAlignVertical="top"
            placeholderTextColor={colors.textMuted}
            style={{ ...input, minHeight: space.xxl * 3 }}
          />
        </View>

        <View style={{ gap: space.sm }}>
          {label("Colour")}
          <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: space.xs }}>
            {TINTS.map(({ tint, label: name }) => {
              const on = values.tint === tint;
              return (
                <Pressable
                  key={tint}
                  testID={`tint-${tint}`}
                  accessibilityRole="radio"
                  accessibilityLabel={name}
                  accessibilityState={{ selected: on }}
                  onPress={() => set("tint", tint)}
                  style={{ width: target, height: target, alignItems: "center", justifyContent: "center" }}
                >
                  <View
                    style={{
                      width: space.xxl + space.xs,
                      height: space.xxl + space.xs,
                      borderRadius: radius.pill,
                      backgroundColor: colors.tints[tint],
                      borderWidth: on ? 2 : 1,
                      borderColor: on ? colors.text : colors.border,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {on ? <Ionicons name="checkmark" size={font.body} color={colors.text} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ gap: space.sm }}>
          {label("Started")}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Started, ${dayLabel(values.startedOn, today)}`}
            accessibilityHint="Choose the day you started"
            onPress={() => setPickingDate(true)}
            style={({ pressed }) => ({
              ...input,
              flexDirection: "row",
              alignItems: "center",
              gap: space.sm,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <Ionicons name="calendar-outline" size={font.body} color={colors.textMuted} />
            <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{dayLabel(values.startedOn, today)}</Text>
          </Pressable>
        </View>

        <View style={{ gap: space.sm }}>
          {label("Reminder")}
          {values.reminderTimes.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: font.body }}>Off</Text>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
              {values.reminderTimes.map((t) => (
                <View
                  key={t}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingLeft: space.lg,
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                  }}
                >
                  <Text style={{ color: colors.text, fontSize: font.body }}>{timeLabel(t)}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove the reminder at ${timeLabel(t)}`}
                    onPress={() => removeTime(t)}
                    style={{ width: target, height: target, alignItems: "center", justifyContent: "center" }}
                  >
                    <Ionicons name="close" size={font.body} color={colors.textMuted} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
          {quietButton("Add a time", () => setPickingTime(true), "add")}
          <Text style={{ color: colors.textMuted, fontSize: font.small }}>{REMINDER_NOTE}</Text>
          {permission === "denied" && values.reminderTimes.length > 0 ? (
            <View style={{ gap: space.sm }}>
              <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted, fontSize: font.small }}>
                {DENIED_NOTE}
              </Text>
              {quietButton("Open phone settings", () => void Linking.openSettings())}
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View
        style={{
          paddingHorizontal: space.lg,
          paddingTop: space.lg,
          paddingBottom: space.lg + bottomInset,
          gap: space.md,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        {leaveAction ? (
          <InlineConfirm
            message={LEAVE_MESSAGE}
            confirmLabel="Leave"
            cancelLabel="Keep editing"
            onConfirm={leave}
            onCancel={() => setLeaveAction(null)}
          />
        ) : (
          <>
            {saveFailed ? (
              <Text accessibilityLiveRegion="polite" style={{ color: colors.caution, fontSize: font.small }}>
                {SAVE_FAILED}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={editId ? "Save" : "Start this habit"}
              accessibilityState={{ disabled: saving, busy: saving }}
              disabled={saving}
              onPress={save}
              style={({ pressed }) => ({
                minHeight: target,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: radius.pill,
                backgroundColor: colors.accent,
                opacity: saving ? 0.6 : 1,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              })}
            >
              <Text style={{ color: colors.accentText, fontSize: font.body, fontWeight: "600" }}>
                {editId ? "Save" : "Start this habit"}
              </Text>
            </Pressable>
          </>
        )}
      </View>

      {pickingDate && !locked ? (
        <Host matchContents>
          <DatePickerDialog
            initialDate={utcMidnight(values.startedOn)}
            selectableDates={{ end: localNoon(maxStarted) }}
            showVariantToggle={false}
            onDateSelected={pickStarted}
            onDismissRequest={() => setPickingDate(false)}
          />
        </Host>
      ) : null}
      {pickingTime && !locked ? (
        <Host matchContents>
          <TimePickerDialog
            initialDate={atTime(firstHour, firstMinute).toISOString()}
            is24Hour={uses24Hour()}
            onDateSelected={(d) => void addTime(d)}
            onDismissRequest={() => setPickingTime(false)}
          />
        </Host>
      ) : null}

      <EmojiSheet
        visible={emojiOpen}
        value={values.emoji}
        onDone={(emoji) => {
          set("emoji", emoji);
          setEmojiOpen(false);
        }}
        onClose={() => setEmojiOpen(false)}
      />
    </View>
  );
}
