import Ionicons from "@expo/vector-icons/Ionicons";
import { DatePickerDialog, Host } from "@expo/ui/jetpack-compose";
import { router, useNavigation, usePreventRemove } from "expo-router";
import { useContext, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { usePluginContext } from "@/core/app-provider";
import { dayLabel, type DayKey } from "@/core/days/days";
import { useToday } from "@/core/days/use-today";
import { expoNotifier } from "@/core/notifications/notifier";
import { askOnce, readReminderSetting } from "@/core/notifications/reminder-setting";
import type { Notifier } from "@/core/notifications/types";
import { dayFromDialog, localNoon, utcMidnight } from "@/core/ui/date-dialog";
import { EmojiSheet } from "@/core/ui/emoji-sheet";
import { InlineConfirm } from "@/core/ui/inline-confirm";
import { KeyboardForm } from "@/core/ui/keyboard-form";
import { PillButton } from "@/core/ui/pill-button";
import { sheetBehindProps } from "@/core/ui/sheet";
import { useChanged } from "@/core/ui/use-changed";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";

import { RECOVERY_REMINDER_DEFAULTS, syncRecoveryReminders } from "../reminders";
import type { RecoveryStarter } from "../starters";
import type { Behaviour, BehaviourInput, History } from "../types";
import { useRecovery } from "../use-recovery";
import { Chip, ChipRow, FieldLabel, Stepper, useInputStyle } from "./form-controls";
import { StarterPicker } from "./starter-picker";
import { WinsEditor, draftFromSuggestion, draftFromWin, parseAmount, toWinInput, type WinDraft } from "./wins-editor";

export const NAME_NEEDED = "Give it a name.";
export const SAVE_FAILED = "That didn't save just now. Please try again.";
export const LEAVE_MESSAGE = "Leave without saving?";

type LeaveAction = Parameters<NonNullable<Parameters<typeof usePreventRemove>[1]>>[0]["data"]["action"];

const MAX_NAME = 40;
const DEFAULT_EMOJI = "🌿";
const SHORTCUTS = ["🌿", "🚭", "🍷", "📱", "💅", "🍬", "☕", "🎲"] as const;

type HistoryChoice = "none" | "length" | "always";
const HISTORY_CHOICES: { choice: HistoryChoice; label: string }[] = [
  { choice: "none", label: "None" },
  { choice: "length", label: "Years and months" },
  { choice: "always", label: "As long as I can remember" },
];

interface FormValues {
  name: string;
  emoji: string;
  startedOn: DayKey;
  history: HistoryChoice;
  /** Kept while another choice is picked, so switching back restores them. */
  years: number;
  months: number;
  wins: WinDraft[];
}

function newValues(today: DayKey, starter: RecoveryStarter | null): FormValues {
  return {
    name: starter?.name ?? "",
    emoji: starter?.emoji ?? DEFAULT_EMOJI,
    startedOn: today,
    history: "none",
    years: 1,
    months: 0,
    wins: (starter?.wins ?? []).map(draftFromSuggestion),
  };
}

function behaviourValues(b: Behaviour): FormValues {
  const h = b.history;
  return {
    name: b.name,
    emoji: b.emoji,
    startedOn: b.startedOn,
    history: h === null ? "none" : h.kind,
    years: h?.kind === "length" ? h.years : 1,
    months: h?.kind === "length" ? h.months : 0,
    wins: b.wins.map(draftFromWin),
  };
}

function historyOf(v: FormValues): History {
  if (v.history === "length") return { kind: "length", years: v.years, months: v.months };
  if (v.history === "always") return { kind: "always" };
  return null;
}

function toInput(v: FormValues): BehaviourInput {
  return {
    name: v.name.trim(),
    emoji: v.emoji,
    startedOn: v.startedOn,
    history: historyOf(v),
    wins: v.wins.map(toWinInput),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * `/recovery/new` (no `id`): the starter list, then the form pre-filled from the choice.
 * `/recovery/<id>/edit`: the form filled in from the saved behaviour.
 */
export function BehaviourFormScreen({ id, notifier = expoNotifier }: { id?: string; notifier?: Notifier }) {
  const { colors, space, font } = useTheme();
  const recovery = useRecovery();
  const today = useToday();
  const [starter, setStarter] = useState<{ pick: RecoveryStarter | null } | null>(null);
  const [loaded, setLoaded] = useState<{ behaviour: Behaviour | null } | null>(null);

  useEffect(() => {
    if (!id) return;
    let live = true;
    recovery
      .get(id)
      .then((behaviour) => live && setLoaded({ behaviour }))
      .catch((e: unknown) => console.warn("[Recovery] couldn't open the behaviour", e));
    return () => {
      live = false;
    };
  }, [recovery, id]);

  if (!id) {
    if (!starter) return <StarterPicker onPick={(pick) => setStarter({ pick })} />;
    return <BehaviourForm initial={newValues(today, starter.pick)} editId={null} notifier={notifier} />;
  }
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  if (!loaded.behaviour) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: space.xl }}>
        <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center" }}>
          {"This one couldn't be found."}
        </Text>
      </View>
    );
  }
  return <BehaviourForm initial={behaviourValues(loaded.behaviour)} editId={loaded.behaviour.id} notifier={notifier} />;
}

function BehaviourForm({
  initial,
  editId,
  notifier,
}: {
  initial: FormValues;
  editId: string | null;
  notifier: Notifier;
}) {
  const { colors, space, radius, font } = useTheme();
  const recovery = useRecovery();
  const ctx = usePluginContext("recovery");
  const { locked, withSystemPrompt } = useAppLock();
  const today = useToday();
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const input = useInputStyle();
  const navigation = useNavigation();

  const [values, setValues] = useState(initial);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);
  const [leaveAction, setLeaveAction] = useState<LeaveAction | null>(null);
  // Saved or left: nothing left to protect, so the guard must let the next navigation through.
  const [done, setDone] = useState(false);
  const savingRef = useRef(false);

  const changed = JSON.stringify(toInput(values)) !== JSON.stringify(toInput(initial));
  const disablePrevention = usePreventRemove(!done && changed, ({ data }) => {
    // A save in flight finishes by navigating itself; ignore back presses meanwhile.
    if (!savingRef.current) setLeaveAction(data.action);
  });

  // The date dialog is its own window above the lock overlay, so it goes when the app locks.
  const lockedNow = useChanged(locked) && locked;
  if (lockedNow) setPickingDate(false);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setSaveFailed(false);
  };

  const pickStarted = (date: Date) => {
    setPickingDate(false);
    const day = dayFromDialog(date);
    set("startedOn", day > today ? today : day);
  };

  /** The first behaviour ever is the moment to ask about notifications, if the Recovery reminder is on. */
  const askAboutReminders = async () => {
    try {
      const reminder = await readReminderSetting(ctx.settings, RECOVERY_REMINDER_DEFAULTS);
      if (reminder.enabled) {
        await askOnce(ctx.settings, notifier, withSystemPrompt);
        // Permission may just have been granted, so plan the reminders now.
        await syncRecoveryReminders(recovery, ctx.settings, notifier);
      }
    } catch (e) {
      console.warn("[Recovery] couldn't ask for notifications", e);
    }
  };

  const save = async () => {
    if (savingRef.current) return;
    setChecked(true);
    if (values.name.trim() === "" || values.wins.some((w) => parseAmount(w.amount) === null)) return;
    savingRef.current = true;
    setSaving(true);
    setSaveFailed(false);
    try {
      if (editId) {
        await recovery.update(editId, toInput(values));
        setDone(true);
        disablePrevention();
        router.back();
        return;
      }
      const first = (await recovery.list({ includeArchived: true })).length === 0;
      const created = await recovery.create(toInput(values));
      if (first) await askAboutReminders();
      setDone(true);
      disablePrevention();
      router.replace(`/recovery/${created.id}`);
    } catch (e) {
      console.warn("[Recovery] couldn't save the behaviour", e);
      savingRef.current = false;
      setSaving(false);
      setSaveFailed(true);
    }
  };

  const leave = () => {
    if (!leaveAction) return;
    setDone(true);
    disablePrevention();
    navigation.dispatch(leaveAction);
  };

  const nameMissing = checked && values.name.trim() === "";

  return (
    <KeyboardForm>
      <ScrollView
        style={{ flex: 1 }}
        {...sheetBehindProps(emojiOpen)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.lg, gap: space.xl }}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.lg }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change emoji"
            onPress={() => setEmojiOpen(true)}
            style={({ pressed }) => ({
              width: space.xxl * 2,
              height: space.xxl * 2,
              borderRadius: radius.pill,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.surfaceAlt,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text testID="form-emoji" allowFontScaling={false} style={{ fontSize: font.heading, color: colors.text }}>
              {values.emoji}
            </Text>
          </Pressable>
          <View style={{ flex: 1, gap: space.sm }}>
            <FieldLabel text="Name" />
            <TextInput
              accessibilityLabel="Name"
              value={values.name}
              onChangeText={(t) => set("name", t)}
              maxLength={MAX_NAME}
              placeholder="e.g. Smoking"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="sentences"
              style={input}
            />
            {nameMissing ? (
              <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted, fontSize: font.small }}>
                {NAME_NEEDED}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={{ gap: space.sm }}>
          <FieldLabel text="In recovery since" />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`In recovery since, ${dayLabel(values.startedOn, today)}`}
            accessibilityHint="Choose the day"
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
          <FieldLabel text="Part of my life for" />
          <ChipRow>
            {HISTORY_CHOICES.map(({ choice, label }) => (
              <Chip
                key={choice}
                testID={`history-${choice}`}
                label={label}
                selected={values.history === choice}
                onPress={() => set("history", choice)}
              />
            ))}
          </ChipRow>
          {values.history === "length" ? (
            <View style={{ gap: space.sm }}>
              <Stepper
                value={values.years}
                min={0}
                max={150}
                shown={plural(values.years, "year")}
                lessLabel="One less year"
                moreLabel="One more year"
                onChange={(n) => set("years", n)}
              />
              <Stepper
                value={values.months}
                min={0}
                max={11}
                shown={plural(values.months, "month")}
                lessLabel="One less month"
                moreLabel="One more month"
                onChange={(n) => set("months", n)}
              />
            </View>
          ) : null}
        </View>

        <View style={{ gap: space.sm }}>
          <FieldLabel text="Wins" />
          <Text style={{ color: colors.textMuted, fontSize: font.small, lineHeight: font.small * 1.4 }}>
            What adds up for every day without it, like money saved or time back.
          </Text>
          <WinsEditor value={values.wins} onChange={(wins) => set("wins", wins)} showMissing={checked} />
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
              <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted, fontSize: font.small }}>
                {SAVE_FAILED}
              </Text>
            ) : null}
            <PillButton label="Save" onPress={save} disabled={saving} />
          </>
        )}
      </View>

      {pickingDate && !locked ? (
        <Host matchContents>
          <DatePickerDialog
            initialDate={utcMidnight(values.startedOn)}
            selectableDates={{ end: localNoon(today) }}
            showVariantToggle={false}
            onDateSelected={pickStarted}
            onDismissRequest={() => setPickingDate(false)}
          />
        </Host>
      ) : null}

      <EmojiSheet
        visible={emojiOpen}
        value={values.emoji}
        shortcuts={SHORTCUTS}
        settings={ctx.settings}
        onDone={(emoji) => {
          set("emoji", emoji);
          setEmojiOpen(false);
        }}
        onClose={() => setEmojiOpen(false)}
      />
    </KeyboardForm>
  );
}
