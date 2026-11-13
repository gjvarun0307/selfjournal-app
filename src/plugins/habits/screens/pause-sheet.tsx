import { DatePickerDialog, Host } from "@expo/ui/jetpack-compose";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { DayKey } from "@/core/days/days";
import { useTheme } from "@/theme/use-theme";

import type { Pause } from "../types";
import { dayFromDialog, localNoon, utcMidnight } from "./date-dialog";
import { shortDate } from "./habit-calendar";
import { Sheet } from "./sheet";

export const UNTIL_BEFORE_FROM = "The end can't be before the start.";

/** "Nov 2 – Nov 4", "Nov 2", or "From Nov 10, until you resume". */
export function pauseText(p: Pick<Pause, "from" | "until">, today: DayKey): string {
  if (p.until === null) return `From ${shortDate(p.from, today)}, until you resume`;
  if (p.until === p.from) return shortDate(p.from, today);
  return `${shortDate(p.from, today)} – ${shortDate(p.until, today)}`;
}

/**
 * Pause a habit: From (any day, past or future) and an optional Until ("Until I resume"). Lists the
 * habit's pauses, each with Remove. The parent hides the sheet when the app locks, which also closes
 * an open date dialog (a dialog is its own window, above the lock overlay).
 */
export function PauseSheet({
  visible,
  pauses,
  today,
  onClose,
  onSave,
  onRemove,
}: {
  visible: boolean;
  pauses: Pause[];
  today: DayKey;
  onClose: () => void;
  onSave: (from: DayKey, until: DayKey | null) => Promise<void>;
  onRemove: (pauseId: string) => Promise<void>;
}) {
  const { colors, space, radius, font } = useTheme();
  const [from, setFrom] = useState(today);
  const [until, setUntil] = useState<DayKey | null>(null);
  const [picking, setPicking] = useState<"from" | "until" | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);

  // Each opening starts fresh: from today, until I resume.
  useEffect(() => {
    if (visible) {
      setFrom(today);
      setUntil(null);
      setInvalid(false);
    } else {
      setPicking(null);
    }
  }, [visible, today]);

  const pick = (date: Date) => {
    const day = dayFromDialog(date);
    if (picking === "from") setFrom(day);
    else setUntil(day);
    setPicking(null);
    setInvalid(false);
  };

  const save = async () => {
    if (busy) return;
    if (until !== null && until < from) {
      setInvalid(true);
      return;
    }
    setBusy(true);
    try {
      await onSave(from, until);
    } catch (e) {
      console.warn("[Habits] couldn't save the pause", e);
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, value: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: space.xxl + space.lg,
        justifyContent: "center",
        paddingHorizontal: space.md,
        paddingVertical: space.xs,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
      })}
    >
      <Text style={{ color: colors.textMuted, fontSize: font.small }}>{label}</Text>
      <Text style={{ color: colors.text, fontSize: font.body }}>{value}</Text>
    </Pressable>
  );

  return (
    <>
      <Sheet visible={visible} onClose={onClose} insetBottom>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
          Pause
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: font.body, lineHeight: font.body * 1.4 }}>
          While paused, it stays off today&apos;s list and its reminders stay quiet. Days already done stay done.
        </Text>
        <View style={{ flexDirection: "row", gap: space.md }}>
          {field("From", shortDate(from, today), () => setPicking("from"))}
          {field("Until", until === null ? "Until I resume" : shortDate(until, today), () => setPicking("until"))}
        </View>
        {until !== null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Until I resume instead"
            onPress={() => {
              setUntil(null);
              setInvalid(false);
            }}
            style={{ alignSelf: "flex-start", minHeight: space.xxl + space.lg, justifyContent: "center" }}
          >
            <Text style={{ color: colors.accent, fontSize: font.body }}>Until I resume instead</Text>
          </Pressable>
        ) : null}
        {invalid ? (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.caution, fontSize: font.small }}>
            {UNTIL_BEFORE_FROM}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => void save()}
          style={({ pressed }) => ({
            minHeight: space.xxl + space.lg,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: radius.pill,
            backgroundColor: colors.accent,
            opacity: busy ? 0.6 : 1,
            transform: [{ scale: pressed ? 0.97 : 1 }],
          })}
        >
          <Text style={{ color: colors.accentText, fontSize: font.body, fontWeight: "600" }}>Save</Text>
        </Pressable>
        {pauses.length > 0 ? (
          <View style={{ gap: space.xs }}>
            <Text style={{ color: colors.textMuted, fontSize: font.small, fontWeight: "600" }}>Pauses</Text>
            {pauses.map((p) => {
              const text = pauseText(p, today);
              return (
                <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
                  <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{text}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      p.until === null ? `Remove the pause from ${shortDate(p.from, today)}` : `Remove the pause ${text}`
                    }
                    onPress={() => onRemove(p.id).catch((e: unknown) => console.warn("[Habits] couldn't remove the pause", e))}
                    style={{ minHeight: space.xxl + space.lg, justifyContent: "center", paddingHorizontal: space.sm }}
                  >
                    <Text style={{ color: colors.accent, fontSize: font.body }}>Remove</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : null}
      </Sheet>
      {visible && picking !== null ? (
        <Host matchContents>
          <DatePickerDialog
            initialDate={utcMidnight(picking === "from" ? from : (until ?? from))}
            selectableDates={picking === "until" ? { start: localNoon(from) } : undefined}
            showVariantToggle={false}
            onDateSelected={pick}
            onDismissRequest={() => setPicking(null)}
          />
        </Host>
      ) : null}
    </>
  );
}
