import { Host, TimePickerDialog } from "@expo/ui/jetpack-compose";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Pressable, ScrollView, Switch, Text, View } from "react-native";

import { useEnabledPlugins, useHost } from "@/core/app-provider";
import { reminderContributors } from "@/core/notifications/reminder-contributors";
import {
  readReminderSetting,
  writeReminderSetting,
  type ReminderSetting,
} from "@/core/notifications/reminder-setting";
import { expoNotifier } from "@/core/notifications/notifier";
import type { Notifier, PermissionState } from "@/core/notifications/types";
import { useChanged } from "@/core/ui/use-changed";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";

export const DENIED_NOTE = "Notifications are turned off for SelfJournal in your phone's settings.";

function uses24Hour(): boolean | undefined {
  try {
    const o = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions();
    if (o.hourCycle) return o.hourCycle === "h23" || o.hourCycle === "h24";
    return o.hour12 === undefined ? undefined : !o.hour12;
  } catch {
    return undefined;
  }
}

function atTime(hour: number, minute: number): Date {
  const d = new Date();
  d.setHours(hour, minute, 0, 0);
  return d;
}

export function RemindersScreen({ notifier = expoNotifier }: { notifier?: Notifier }) {
  const { colors, space, radius, font } = useTheme();
  const host = useHost();
  const enabledIds = useEnabledPlugins();
  const { locked, withSystemPrompt } = useAppLock();
  const contributors = reminderContributors(host.list(), enabledIds);
  const idsKey = contributors.map((d) => d.id).join("|");
  const [values, setValues] = useState<Record<string, ReminderSetting>>({});
  const [permission, setPermission] = useState<PermissionState>("undetermined");
  const [pickingFor, setPickingFor] = useState<string | null>(null);

  const refreshPermission = useCallback(
    () => notifier.permission().then(setPermission, () => undefined),
    [notifier],
  );

  const syncOne = useCallback(
    (id: string) => {
      const def = host.list().find((d) => d.id === id);
      return def?.reminder?.sync(host.contextFor(id)).catch((e) => console.warn("Could not update the reminder", e));
    },
    [host],
  );

  useEffect(() => {
    let live = true;
    const list = reminderContributors(host.list(), host.enabledIds());
    Promise.all(
      list.map(async (d) => [d.id, await readReminderSetting(host.contextFor(d.id).settings, d.reminder!.defaults)] as const),
    ).then(
      (pairs) => live && setValues(Object.fromEntries(pairs)),
      () => undefined,
    );
    refreshPermission();
    return () => {
      live = false;
    };
  }, [host, idsKey, refreshPermission]);

  // Back from the phone's settings: the permission may have changed, and a newly granted one should schedule.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      (async () => {
        const p = await notifier.permission();
        setPermission(p);
        if (p === "granted") {
          for (const d of reminderContributors(host.list(), host.enabledIds())) await syncOne(d.id);
        }
      })().catch((e) => console.warn("Could not refresh the reminders", e));
    });
    return () => sub.remove();
  }, [notifier, host, syncOne]);

  // The dialog is its own window above the lock overlay, so it must go when the app locks.
  const lockedNow = useChanged(locked) && locked;
  if (lockedNow) setPickingFor(null);

  const change = async (id: string, next: ReminderSetting) => {
    setValues((v) => ({ ...v, [id]: next }));
    try {
      await writeReminderSetting(host.contextFor(id).settings, next);
      if (next.enabled && (await notifier.permission()) === "undetermined") {
        await withSystemPrompt(() => notifier.request());
      }
      await syncOne(id);
    } catch (e) {
      console.warn("Could not update the reminder", e);
    }
    await refreshPermission();
  };

  const allow = async () => {
    try {
      await withSystemPrompt(() => notifier.request());
      for (const d of contributors) await syncOne(d.id);
    } catch (e) {
      console.warn("Could not update the reminders", e);
    }
    await refreshPermission();
  };

  const row = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  };
  const pill = {
    alignSelf: "flex-start" as const,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  };

  const loaded = contributors.filter((d) => values[d.id]);
  const picking = contributors.find((d) => d.id === pickingFor);
  const pickingValue = picking ? values[picking.id] : undefined;
  const anyOn = loaded.some((d) => values[d.id]!.enabled);

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: space.lg, gap: space.md }}
    >
      {loaded.map((d) => {
        const r = values[d.id]!;
        const timeLabel = atTime(r.hour, r.minute).toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
        });
        const { title, note } = d.reminder!;
        return (
          <View key={d.id} style={{ gap: space.sm }}>
            <View style={row}>
              <View style={{ flex: 1, gap: space.xs }}>
                <Text style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>{title}</Text>
                <Text style={{ color: colors.textMuted, fontSize: font.small }}>{note}</Text>
              </View>
              <Switch
                accessibilityLabel={`${title} reminder`}
                value={r.enabled}
                onValueChange={(enabled) => void change(d.id, { ...r, enabled })}
                trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
                thumbColor={colors.surface}
                ios_backgroundColor={colors.surfaceAlt}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${title} time, ${timeLabel}`}
              onPress={() => setPickingFor(d.id)}
              style={row}
            >
              <Text style={{ flex: 1, color: colors.text, fontSize: font.body, fontWeight: "600" }}>Time</Text>
              <Text style={{ color: colors.textMuted, fontSize: font.body }}>{timeLabel}</Text>
            </Pressable>
          </View>
        );
      })}

      {permission === "denied" && loaded.length > 0 ? (
        <View style={{ gap: space.md, padding: space.lg }}>
          <Text style={{ color: colors.textMuted, fontSize: font.small }}>{DENIED_NOTE}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open phone settings"
            onPress={() => void Linking.openSettings()}
            style={pill}
          >
            <Text style={{ color: colors.text, fontSize: font.small }}>Open phone settings</Text>
          </Pressable>
        </View>
      ) : null}

      {permission === "undetermined" && anyOn ? (
        <View style={{ padding: space.lg }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Allow notifications"
            onPress={() => void allow()}
            style={pill}
          >
            <Text style={{ color: colors.text, fontSize: font.small }}>Allow notifications</Text>
          </Pressable>
        </View>
      ) : null}

      {picking && pickingValue && !locked ? (
        <Host matchContents>
          <TimePickerDialog
            initialDate={atTime(pickingValue.hour, pickingValue.minute).toISOString()}
            is24Hour={uses24Hour()}
            onDateSelected={(d) => {
              setPickingFor(null);
              void change(picking.id, { ...pickingValue, hour: d.getHours(), minute: d.getMinutes() });
            }}
            onDismissRequest={() => setPickingFor(null)}
          />
        </Host>
      ) : null}
    </ScrollView>
  );
}
