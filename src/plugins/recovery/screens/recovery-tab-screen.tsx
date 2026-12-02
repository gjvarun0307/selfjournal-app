import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { usePluginContext } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { shortDate } from "@/core/days/format";
import { useToday } from "@/core/days/use-today";
import type { AppSettings } from "@/core/settings/app-settings";
import { PillButton } from "@/core/ui/pill-button";
import { sheetBehindProps } from "@/core/ui/sheet";
import { useTheme } from "@/theme/use-theme";

import { milestoneLabel, nextLine } from "../messages";
import { dueMilestoneSheet } from "../milestones";
import type { RecoveryService, WinTotal } from "../recovery-service";
import type { Behaviour } from "../types";
import { useRecovery, useRecoveryVersion } from "../use-recovery";
import { BehaviourCard } from "./behaviour-card";
import { MilestoneSheet, type MilestoneMoment } from "./milestone-sheet";
import { SupportLink } from "./support-link";

export const EMPTY_COPY = "Stepping away from something? You can track it here, at your own pace.";

interface Loaded {
  day: DayKey;
  cards: { behaviour: Behaviour; totals: WinTotal[] }[];
  archived: number;
}

/** The first active behaviour with a milestone sheet due today, with its line. Null when none is due. */
async function dueMilestone(svc: RecoveryService, settings: AppSettings, today: DayKey): Promise<MilestoneMoment | null> {
  for (const b of await svc.list()) {
    const m = dueMilestoneSheet(b, today, await svc.shownMilestones(b.id));
    if (!m) continue;
    const line = await nextLine("milestone", { since: shortDate(b.startedOn, today), label: milestoneLabel(m.key) }, settings);
    return { behaviour: b, key: m.key, line };
  }
  return null;
}

/**
 * One card per active behaviour, the Archived link and "Need support?". Each time the tab is shown, and on
 * each new day while it is, Recovery is marked opened today and at most one due milestone sheet appears.
 */
export function RecoveryTabScreen() {
  const { colors, space, font } = useTheme();
  const recovery = useRecovery();
  const version = useRecoveryVersion();
  const settings = usePluginContext("recovery").settings;
  const today = useToday();

  const [data, setData] = useState<Loaded | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const all = await recovery.list({ includeArchived: true });
      const active = all.filter((b) => b.archivedAt === null);
      const cards = [];
      for (const b of active) cards.push({ behaviour: b, totals: await recovery.totals(b) });
      if (live) setData({ day: today, cards, archived: all.length - active.length });
    })().catch((e: unknown) => console.warn("[Recovery] couldn't load the tab", e));
    return () => {
      live = false;
    };
  }, [recovery, version, today]);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Counts focus events; `focused` stops a new day noticed in the background from counting as an open.
  const focused = useRef(false);
  const [shown, setShown] = useState(0);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      setShown((n) => n + 1);
      return () => {
        focused.current = false;
      };
    }, []),
  );

  const [moment, setMoment] = useState<MilestoneMoment | null>(null);
  const momentShowing = useEffectEvent(() => moment !== null);
  // Opens run one after another, so two at once (focus and a new day) never show one milestone twice.
  const opens = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (shown === 0 || !focused.current) return;
    opens.current = opens.current
      .then(async () => {
        await recovery.markOpened(today);
        if (momentShowing()) return;
        const next = await dueMilestone(recovery, settings, today);
        if (!next || !mounted.current) return;
        setMoment(next);
        await recovery.markMilestoneShown(next.behaviour.id, next.key);
      })
      .catch((e: unknown) => console.warn("[Recovery] couldn't mark the tab opened", e));
  }, [recovery, settings, today, shown]);

  const newBehaviour = () => router.push("/recovery/new");
  const empty = data !== null && data.cards.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        testID="recovery-list"
        {...sheetBehindProps(moment !== null)}
        contentContainerStyle={{ paddingBottom: space.xxl, gap: space.md }}
      >
        {data && !empty ? (
          <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: space.lg, paddingTop: space.md }}>
            <PillButton label="New" icon="add" onPress={newBehaviour} />
          </View>
        ) : null}

        {empty ? (
          <View style={{ alignItems: "center", gap: space.md, paddingTop: space.xxl, paddingHorizontal: space.xl }}>
            <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center", lineHeight: font.body * 1.4 }}>
              {EMPTY_COPY}
            </Text>
            <PillButton label="New" icon="add" onPress={newBehaviour} />
          </View>
        ) : null}

        {data?.cards.map((c) => (
          <BehaviourCard key={c.behaviour.id} behaviour={c.behaviour} totals={c.totals} today={data.day} />
        ))}

        {data && data.archived > 0 ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push("/recovery/archived")}
            style={{ alignSelf: "center", minHeight: space.xxl + space.lg, justifyContent: "center", paddingHorizontal: space.lg, marginTop: space.sm }}
          >
            <Text style={{ color: colors.accent, fontSize: font.body }}>{`Archived (${data.archived})`}</Text>
          </Pressable>
        ) : null}

        {data ? <SupportLink /> : null}
      </ScrollView>
      <MilestoneSheet moment={moment} onClose={() => setMoment(null)} />
    </View>
  );
}
