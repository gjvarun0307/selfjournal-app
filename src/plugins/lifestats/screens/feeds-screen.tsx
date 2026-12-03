import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Switch, Text, View } from "react-native";

import { useEnabledPlugins, usePluginContext } from "@/core/app-provider";
import type { StatTarget } from "@/core/lifestats/types";
import { Sheet, sheetBehindProps } from "@/core/ui/sheet";
import { useChanged } from "@/core/ui/use-changed";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";

import type { Stat, StatMapping } from "../lifestats-service";
import { MAX_STATS_PER_TARGET } from "../numbers";
import { useLifeStats, useLifeStatsVersion } from "../use-lifestats";

export const INTRO = "Each tick, clean day or entry adds points to the stats it feeds.";
const NOTHING = "Nothing yet";

interface Group {
  pluginId: string;
  pluginName: string;
  targets: StatTarget[];
}

/** "What feeds each stat": which stats each habit, behaviour or entry type adds points to. */
export function FeedsScreen() {
  const lifeStats = useLifeStats();
  const version = useLifeStatsVersion();
  const ctx = usePluginContext("lifestats");
  const enabled = useEnabledPlugins();
  const { locked } = useAppLock();
  const { colors, space, radius, font } = useTheme();

  const [groups, setGroups] = useState<Group[]>([]);
  const [shown, setShown] = useState<Stat[]>([]);
  const [mappings, setMappings] = useState<StatMapping[]>([]);
  const [open, setOpen] = useState<StatTarget | null>(null);
  // What the user has chosen but the reload hasn't confirmed yet, by target key. The ref is the latest intent
  // (read by the next toggle); the state mirrors it for rendering. Saves run one after another on `chain`.
  const [pending, setPending] = useState<Record<string, string[]>>({});
  const pendingRef = useRef<Record<string, string[]>>({});
  const chain = useRef<Promise<void>>(Promise.resolve());
  const setIntent = (next: Record<string, string[]>) => {
    pendingRef.current = next;
    setPending(next);
  };

  useEffect(() => {
    let live = true;
    const sources = ctx.plugins.lifeStatsSources().filter((s) => enabled.includes(s.pluginId));
    Promise.all([
      Promise.all(
        sources.map(async (s) => ({
          pluginId: s.pluginId,
          pluginName: s.pluginName,
          targets: (await s.targets()).filter((t) => !t.archived),
        })),
      ),
      lifeStats.stats(),
      lifeStats.mappings(),
    ]).then(
      ([g, stats, m]) => {
        if (!live) return;
        setGroups(g.filter((x) => x.targets.length > 0));
        setShown(stats.filter((s) => !s.removed));
        setMappings(m);
        // Drop intents the reload now confirms (a newer, different intent stays).
        const kept = { ...pendingRef.current };
        for (const key of Object.keys(kept)) {
          const [a, t] = key.split("\u0000");
          const saved = m.find((x) => x.actionId === a && x.targetId === t)?.statIds ?? [];
          const live = stats.filter((x) => !x.removed && saved.includes(x.id)).map((x) => x.id);
          if (live.length === kept[key].length && live.every((id) => kept[key].includes(id))) delete kept[key];
        }
        setIntent(kept);
      },
      (e: unknown) => console.warn("[Life stats] couldn't load what feeds each stat", e),
    );
    return () => {
      live = false;
    };
  }, [ctx, lifeStats, enabled, version]);

  const lockedNow = useChanged(locked) && locked;
  if (lockedNow) setOpen(null);

  const keyOf = (t: StatTarget) => `${t.actionId}\u0000${t.id}`;
  const savedIds = (t: StatTarget): string[] => {
    const ids = mappings.find((m) => m.actionId === t.actionId && m.targetId === t.id)?.statIds ?? [];
    return shown.filter((s) => ids.includes(s.id)).map((s) => s.id);
  };
  const shownIds = (t: StatTarget): string[] => pending[keyOf(t)] ?? savedIds(t);

  const toggle = (t: StatTarget, statId: string, on: boolean) => {
    const key = keyOf(t);
    const current = pendingRef.current[key] ?? savedIds(t);
    if (on === current.includes(statId)) return;
    const next = on ? [...current, statId] : current.filter((id) => id !== statId);
    setIntent({ ...pendingRef.current, [key]: next });
    chain.current = chain.current.then(async () => {
      try {
        await lifeStats.setMapping(t.actionId, t.id, next);
      } catch (e) {
        console.warn("[Life stats] couldn't save", e);
        const rest = { ...pendingRef.current };
        delete rest[key];
        setIntent(rest);
      }
    });
  };

  const openIds = open ? shownIds(open) : [];
  const full = openIds.length >= MAX_STATS_PER_TARGET;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1 }} {...sheetBehindProps(open !== null)}>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
          <Text style={{ color: colors.textMuted, fontSize: font.small, lineHeight: font.small * 1.4 }}>{INTRO}</Text>
          {groups.map((g) => (
            <View key={g.pluginId} style={{ gap: space.sm }}>
              <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
                {g.pluginName}
              </Text>
              {g.targets.map((t) => {
                const chips = shown.filter((s) => shownIds(t).includes(s.id));
                return (
                  <Pressable
                    key={`${t.actionId}:${t.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.label}, feeds ${chips.length ? chips.map((c) => c.name).join(" and ") : NOTHING.toLowerCase()}`}
                    onPress={() => setOpen(t)}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: space.sm,
                      minHeight: space.xxl + space.lg,
                      opacity: pressed ? 0.8 : 1,
                    })}
                  >
                    <Text style={{ fontSize: font.title }}>{t.emoji}</Text>
                    <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{t.label}</Text>
                    {chips.length === 0 ? (
                      <Text style={{ color: colors.textMuted, fontSize: font.small }}>{NOTHING}</Text>
                    ) : (
                      chips.map((c) => (
                        <Text
                          key={c.id}
                          style={{
                            color: colors.text,
                            fontSize: font.small,
                            backgroundColor: colors.surfaceAlt,
                            borderRadius: radius.md,
                            paddingHorizontal: space.sm,
                            paddingVertical: space.xs,
                            overflow: "hidden",
                          }}
                        >
                          {`${c.emoji} ${c.name}`}
                        </Text>
                      ))
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </ScrollView>
      </View>

      <Sheet visible={open !== null} onClose={() => setOpen(null)} insetBottom>
        {open ? (
          <>
            <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.title, fontWeight: "600" }}>
              {`${open.label} feeds…`}
            </Text>
            {shown.map((s) => {
              const on = openIds.includes(s.id);
              const disabled = full && !on;
              return (
                <View
                  key={s.id}
                  style={{ flexDirection: "row", alignItems: "center", gap: space.sm, opacity: disabled ? 0.5 : 1 }}
                >
                  <Text style={{ fontSize: font.title }}>{s.emoji}</Text>
                  <Text style={{ flex: 1, color: colors.text, fontSize: font.body }}>{s.name}</Text>
                  <Switch
                    accessibilityLabel={s.name}
                    value={on}
                    disabled={disabled}
                    accessibilityState={{ checked: on, disabled }}
                    onValueChange={(v) => toggle(open, s.id, v)}
                    trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
                    thumbColor={colors.surface}
                    ios_backgroundColor={colors.surfaceAlt}
                  />
                </View>
              );
            })}
            {full ? <Text style={{ color: colors.textMuted, fontSize: font.small }}>Up to two</Text> : null}
          </>
        ) : null}
      </Sheet>
    </View>
  );
}
