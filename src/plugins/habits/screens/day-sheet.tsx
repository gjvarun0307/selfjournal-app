import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState } from "react";
import { Text, View } from "react-native";

import type { DayKey } from "@/core/days/days";
import { PillButton } from "@/core/ui/pill-button";
import { useTheme } from "@/theme/use-theme";

import type { DayMark } from "./habit-calendar";
import { longDate } from "./habits-tab-screen";
import { Sheet } from "@/core/ui/sheet";
import { useChanged } from "@/core/ui/use-changed";

/**
 * One past day of a habit: "Mark done" when it isn't done (no celebration, just a quiet note), else
 * "Write about this day" (Journal on and no entry yet) and "Unmark".
 */
export function DaySheet({
  day,
  mark,
  journalOn,
  onClose,
  onMarkDone,
  onUnmark,
  onWrite,
}: {
  day: DayKey | null;
  mark: DayMark | undefined;
  journalOn: boolean;
  onClose: () => void;
  onMarkDone: (day: DayKey) => Promise<void>;
  onUnmark: (day: DayKey) => Promise<void>;
  onWrite: (day: DayKey) => void;
}) {
  const { colors, space, font } = useTheme();
  const [marked, setMarked] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const dayChanged = useChanged(day);
  if (dayChanged) setMarked(false);

  const done = mark?.done === true;
  const hasEntry = journalOn && mark?.entryId != null;

  const run = async (action: () => Promise<void>) => {
    // One action at a time: a quick second press is ignored.
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      console.warn("[Habits] couldn't change that day", e);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet visible={day !== null} onClose={onClose} insetBottom>
      {day !== null ? (
        <>
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
            {longDate(day)}
          </Text>
          {mark?.paused ? <Text style={{ color: colors.textMuted, fontSize: font.body }}>Paused that day.</Text> : null}
          {done ? (
            <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
              <Ionicons name="checkmark-circle" size={font.title} color={colors.positive} />
              <Text style={{ color: colors.text, fontSize: font.body }}>{marked ? "Marked done." : "Done."}</Text>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: space.md, marginTop: space.sm }}>
            {done ? (
              <>
                <DayButton label="Unmark" onPress={() => void run(() => onUnmark(day))} filled={false} disabled={busy} />
                {journalOn && !hasEntry ? (
                  <DayButton label="Write about this day" onPress={() => onWrite(day)} filled disabled={busy} />
                ) : null}
              </>
            ) : (
              <DayButton
                label="Mark done"
                onPress={() =>
                  void run(async () => {
                    await onMarkDone(day);
                    setMarked(true);
                  })
                }
                filled
                disabled={busy}
              />
            )}
          </View>
        </>
      ) : null}
    </Sheet>
  );
}

/** One of the sheet's buttons, sharing the row equally with the other. */
function DayButton({ label, onPress, filled, disabled }: { label: string; onPress: () => void; filled: boolean; disabled: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <PillButton label={label} onPress={onPress} variant={filled ? "filled" : "outline"} disabled={disabled} />
    </View>
  );
}
