import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useEnabledPlugins, useHost } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { shortDate } from "@/core/days/format";
import { useToday } from "@/core/days/use-today";
import { newEntryHref } from "@/core/entry-links";
import { InlineConfirm } from "@/core/ui/inline-confirm";
import { PillButton } from "@/core/ui/pill-button";
import { sheetBehindProps } from "@/core/ui/sheet";
import { useChanged } from "@/core/ui/use-changed";
import { useTheme } from "@/theme/use-theme";

import { winLine } from "../format";
import type { LinkedEntry, WinTotal } from "../recovery-service";
import type { Behaviour, History } from "../types";
import { useRecovery, useRecoveryVersion } from "../use-recovery";
import { sinceLine } from "./behaviour-card";
import { FixSlipsSheet } from "./fix-slips-sheet";
import { behaviourLink, SlipSheet } from "./slip-sheet";
import { SupportLink } from "./support-link";

export const BEHAVIOUR_MISSING_COPY = "This one couldn't be found.";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * "Part of your life for 10 years" / "…for about 10 years" (months round to the nearest year) / "…for about
 * 8 months" / "…for as long as you can remember". Null when there is no history to show.
 */
export function historyLine(h: History): string | null {
  if (h === null) return null;
  const lead = "Part of your life for";
  if (h.kind === "always") return `${lead} as long as you can remember`;
  if (h.years === 0) return h.months === 0 ? null : `${lead} about ${plural(h.months, "month")}`;
  if (h.months === 0) return `${lead} ${plural(h.years, "year")}`;
  return `${lead} about ${plural(h.years + (h.months >= 6 ? 1 : 0), "year")}`;
}

interface Loaded {
  behaviour: Behaviour;
  totals: WinTotal[];
  /** Newest first. */
  slips: DayKey[];
  /** Newest first. */
  linked: LinkedEntry[];
}

/**
 * A behaviour's page (design §7): header, history, wins, Log a slip, From your journal (Journal on), Edit /
 * Archive / Delete, and a quiet Fix a logged slip link when slips exist. Nothing here counts slips or clean
 * days. Opening it counts as opening Recovery today.
 */
export function BehaviourScreen({ id }: { id: string }) {
  const { colors, space, radius, font } = useTheme();
  const recovery = useRecovery();
  const version = useRecoveryVersion();
  const journalOn = useEnabledPlugins().includes("journal");
  const host = useHost();
  const today = useToday();
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;

  const [data, setData] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  const [slipping, setSlipping] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const behaviour = await recovery.get(id);
      if (!behaviour) {
        if (live) setMissing(true);
        return;
      }
      const loaded: Loaded = {
        behaviour,
        totals: await recovery.totals(behaviour),
        slips: await recovery.slips(id),
        linked: await recovery.linkedEntries(id),
      };
      if (live) {
        setMissing(false);
        setData(loaded);
      }
    })().catch((e: unknown) => console.warn("[Recovery] couldn't load the behaviour", e));
    return () => {
      live = false;
    };
  }, [recovery, id, version, today]);

  useFocusEffect(
    useCallback(() => {
      recovery.markOpened(today).catch((e: unknown) => console.warn("[Recovery] couldn't mark Recovery opened", e));
    }, [recovery, today]),
  );

  // The last logged day removed: nothing left to fix.
  const noSlips = data !== null && data.slips.length === 0;
  const slipsGone = useChanged(noSlips) && noSlips;
  if (slipsGone) setFixing(false);

  /** One write at a time; a quick second press is ignored. */
  const once = async (what: string, action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
    } catch (e) {
      console.warn(`[Recovery] couldn't ${what}`, e);
    } finally {
      busy.current = false;
    }
  };

  if (missing) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: space.xl, justifyContent: "center" }}>
        <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center" }}>{BEHAVIOUR_MISSING_COPY}</Text>
      </View>
    );
  }
  if (!data) return <View style={{ flex: 1, backgroundColor: colors.background }} />;

  const b = data.behaviour;
  const history = historyLine(b.history);
  const totalOf = new Map(data.totals.map((t) => [t.winId, t.total]));
  const target = space.xxl + space.lg; // 48 dp

  /** The type's display name from any plugin's registered types; null when unknown. */
  const typeName = (typeId: string | null) => (typeId ? (host.entryType(typeId)?.name ?? null) : null);

  const heading = (text: string) => (
    <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>
      {text}
    </Text>
  );

  const quietLink = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ alignSelf: "center", minHeight: target, justifyContent: "center", paddingHorizontal: space.lg }}
    >
      <Text style={{ color: colors.textMuted, fontSize: font.body }}>{label}</Text>
    </Pressable>
  );

  const archive = () =>
    once("archive", async () => {
      await recovery.setArchived(b.id, true);
      router.back();
    });

  const remove = () =>
    once("delete the behaviour", async () => {
      await recovery.remove(b.id);
      router.back();
    });

  const removeSlip = (day: DayKey) => {
    recovery.removeSlip(b.id, day).catch((e: unknown) => console.warn("[Recovery] couldn't remove the slip", e));
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        {...sheetBehindProps(slipping || fixing)}
        contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl + bottomInset }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.lg }}>
          <View
            style={{
              width: space.xxl + space.xl,
              height: space.xxl + space.xl,
              borderRadius: radius.pill,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.surfaceAlt,
            }}
          >
            <Text allowFontScaling={false} style={{ fontSize: font.heading, color: colors.text }}>
              {b.emoji}
            </Text>
          </View>
          <View style={{ flex: 1, gap: space.xs }}>
            <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
              {b.name}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: font.small }}>{sinceLine(b, today)}</Text>
          </View>
        </View>

        {history ? <Text style={{ color: colors.textMuted, fontSize: font.body }}>{history}</Text> : null}

        {b.wins.length > 0 ? (
          <View style={{ gap: space.sm }}>
            {heading("Wins")}
            {b.wins.map((w) => (
              <Text key={w.id} style={{ color: colors.text, fontSize: font.body }}>
                {winLine(w, totalOf.get(w.id) ?? 0)}
              </Text>
            ))}
          </View>
        ) : null}

        <PillButton label="Log a slip" variant="outline" onPress={() => setSlipping(true)} />

        {journalOn ? (
          <View style={{ gap: space.sm }}>
            {heading("From your journal")}
            {data.linked.map((l) => (
              <Pressable
                key={l.entryId}
                testID={`linked-entry-${l.entryId}`}
                accessibilityRole="button"
                accessibilityLabel={`${typeName(l.typeId) ?? "Journal entry"}, ${shortDate(l.day, today)}`}
                onPress={() => router.push({ pathname: "/journal/[id]", params: { id: l.entryId } })}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space.md,
                  minHeight: target,
                  paddingHorizontal: space.lg,
                  borderRadius: radius.md,
                  borderCurve: "continuous",
                  backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
                })}
              >
                <Ionicons name="document-text-outline" size={font.body} color={colors.textMuted} />
                <Text style={{ color: colors.text, fontSize: font.body }}>{shortDate(l.day, today)}</Text>
                <View style={{ flex: 1 }}>
                  {typeName(l.typeId) ? (
                    <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: font.small }}>
                      {typeName(l.typeId)}
                    </Text>
                  ) : null}
                </View>
                <Ionicons name="chevron-forward" size={space.lg + space.xs} color={colors.textMuted} />
              </Pressable>
            ))}
            <PillButton
              label="Write a recovery note"
              icon="create-outline"
              variant="outline"
              onPress={() =>
                router.push(
                  newEntryHref({
                    typeId: "recovery.note",
                    day: today,
                    link: behaviourLink(b),
                    returnTo: `/recovery/${b.id}`,
                  }),
                )
              }
            />
          </View>
        ) : null}

        {confirmingDelete ? (
          <InlineConfirm
            message={`Delete ${b.name}? Its wins and logged days go too. Journal entries about it stay in your journal.`}
            confirmLabel="Delete"
            cancelLabel="Keep it"
            onConfirm={() => void remove()}
            onCancel={() => setConfirmingDelete(false)}
          />
        ) : (
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row", gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <PillButton
                  label="Edit"
                  variant="outline"
                  onPress={() => router.push({ pathname: "/recovery/[id]/edit", params: { id: b.id } })}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PillButton label="Archive" variant="outline" onPress={() => void archive()} />
              </View>
            </View>
            {quietLink("Delete", () => setConfirmingDelete(true))}
          </View>
        )}

        <View>
          {data.slips.length > 0 ? quietLink("Fix a logged slip", () => setFixing(true)) : null}
          <SupportLink />
        </View>
      </ScrollView>

      <SlipSheet behaviour={b} visible={slipping} onClose={() => setSlipping(false)} />
      <FixSlipsSheet
        visible={fixing && data.slips.length > 0}
        slips={data.slips}
        today={today}
        onRemove={removeSlip}
        onClose={() => setFixing(false)}
      />
    </View>
  );
}
