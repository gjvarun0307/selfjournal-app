import Ionicons from "@expo/vector-icons/Ionicons";
import { DatePickerDialog, Host } from "@expo/ui/jetpack-compose";
import { router } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { useEnabledPlugins, usePluginContext } from "@/core/app-provider";
import { dayLabel, type DayKey } from "@/core/days/days";
import { shortDate } from "@/core/days/format";
import { useToday } from "@/core/days/use-today";
import { newEntryHref } from "@/core/entry-links";
import { dayFromDialog, localNoon, utcMidnight } from "@/core/ui/date-dialog";
import { PillButton } from "@/core/ui/pill-button";
import { Sheet } from "@/core/ui/sheet";
import { useChanged } from "@/core/ui/use-changed";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";

import { nextLine } from "../messages";
import type { Behaviour } from "../types";
import { useRecovery } from "../use-recovery";
import { Chip, ChipRow, useInputStyle } from "./form-controls";

export const ALREADY_LOGGED = "That day is already logged.";
export const LOG_FAILED = "That didn't save just now. Please try again.";

/** The link a journal entry about `b` carries. */
export function behaviourLink(b: Behaviour) {
  return { pluginId: "recovery", refId: b.id, label: b.name, emoji: b.emoji };
}

/**
 * Log a slip (design §8): pick the day (today, or one from the start date to today), then a calm line.
 * With Journal on, it offers a Slip reflection, only if it helps. The date dialog is its own window above
 * the app lock, so it closes when the app locks.
 */
export function SlipSheet({ behaviour: b, visible, onClose }: { behaviour: Behaviour; visible: boolean; onClose: () => void }) {
  const { colors, space, font } = useTheme();
  const recovery = useRecovery();
  const settings = usePluginContext("recovery").settings;
  const journalOn = useEnabledPlugins().includes("journal");
  const { locked } = useAppLock();
  const today = useToday();
  const input = useInputStyle();

  const [day, setDay] = useState<DayKey>(today);
  const [picking, setPicking] = useState(false);
  const [logged, setLogged] = useState<{ day: DayKey; line: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  // Each opening starts again at "Which day?" with today chosen.
  const opening = useChanged(visible ? today : null) && visible;
  if (opening) {
    setDay(today);
    setLogged(null);
    setFailed(false);
  }

  const hidden = locked || !visible;
  const hiding = useChanged(hidden) && hidden;
  if (hiding) setPicking(false);

  const pick = (date: Date) => {
    setPicking(false);
    const picked = dayFromDialog(date);
    setDay(picked > today ? today : picked < b.startedOn ? b.startedOn : picked);
  };

  const log = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const { added } = await recovery.logSlip(b.id, day);
      const line = added ? await nextLine("slip", { since: shortDate(b.startedOn, today) }, settings) : ALREADY_LOGGED;
      setLogged({ day, line });
    } catch (e) {
      console.warn("[Recovery] couldn't log the slip", e);
      setFailed(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const write = (slipDay: DayKey) => {
    onClose();
    router.push(newEntryHref({ typeId: "recovery.slip", day: slipDay, link: behaviourLink(b), returnTo: `/recovery/${b.id}` }));
  };

  /** Two pills side by side, the quiet one first. */
  const pair = (quiet: ReactNode, main: ReactNode) => (
    <View style={{ flexDirection: "row", gap: space.md }}>
      <View style={{ flex: 1 }}>{quiet}</View>
      <View style={{ flex: 1 }}>{main}</View>
    </View>
  );

  return (
    <>
      <Sheet visible={visible} onClose={onClose} insetBottom>
        {logged === null ? (
          <>
            <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
              Which day?
            </Text>
            <ChipRow>
              <Chip testID="slip-today" label="Today" selected={day === today} onPress={() => setDay(today)} />
            </ChipRow>
            <Pressable
              testID="slip-other-day"
              accessibilityRole="button"
              accessibilityLabel={day === today ? "Another day" : `Another day, ${dayLabel(day, today)}`}
              accessibilityHint="Choose the day"
              onPress={() => setPicking(true)}
              style={({ pressed }) => ({
                ...input,
                flexDirection: "row",
                alignItems: "center",
                gap: space.sm,
                borderColor: day === today ? colors.border : colors.accent,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Ionicons name="calendar-outline" size={font.body} color={colors.textMuted} />
              <Text style={{ flex: 1, color: day === today ? colors.textMuted : colors.text, fontSize: font.body }}>
                {day === today ? "Another day" : dayLabel(day, today)}
              </Text>
            </Pressable>
            {failed ? (
              <Text accessibilityLiveRegion="polite" style={{ color: colors.textMuted, fontSize: font.small }}>
                {LOG_FAILED}
              </Text>
            ) : null}
            {pair(
              <PillButton label="Cancel" variant="outline" onPress={onClose} />,
              <PillButton label="Log it" onPress={() => void log()} disabled={busy} />,
            )}
          </>
        ) : (
          <>
            <Text
              testID="slip-line"
              accessibilityLiveRegion="polite"
              style={{ color: colors.text, fontSize: font.title, fontWeight: "600", lineHeight: font.title * 1.3 }}
            >
              {logged.line}
            </Text>
            {journalOn ? (
              <>
                <Text style={{ color: colors.textMuted, fontSize: font.body, lineHeight: font.body * 1.4 }}>
                  Want to write about it? Only if it helps.
                </Text>
                {pair(
                  <PillButton label="Not now" variant="outline" onPress={onClose} />,
                  <PillButton label="Write about it" onPress={() => write(logged.day)} />,
                )}
              </>
            ) : (
              <PillButton label="Done" variant="outline" onPress={onClose} />
            )}
          </>
        )}
      </Sheet>
      {visible && picking && !locked ? (
        <Host matchContents>
          <DatePickerDialog
            initialDate={utcMidnight(day)}
            selectableDates={{ start: localNoon(b.startedOn), end: localNoon(today) }}
            showVariantToggle={false}
            onDateSelected={pick}
            onDismissRequest={() => setPicking(false)}
          />
        </Host>
      ) : null}
    </>
  );
}
