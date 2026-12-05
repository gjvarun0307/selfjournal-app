import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { usePluginContext } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import type { StickerDef } from "@/core/stickers/types";
import { PillButton } from "@/core/ui/pill-button";
import { Sheet } from "@/core/ui/sheet";
import { useTheme } from "@/theme/use-theme";
import type { StickerChoice } from "../types";
import { readRecentStickers, rememberSticker, STICKER_PACK, stickerLabel, trayAchievements, type PackSticker } from "../stickers";

export const NO_ACHIEVEMENTS_COPY = "Achievements you unlock show up here.";

type Tab = "pack" | "achievements";

/**
 * The sticker tray: a Pack tab (recents, then groups of emoji) and an Achievements tab (what enabled
 * plugins offer: this day's first). A tap picks a sticker; the caller places it and closes the tray.
 */
export function StickerTray({
  visible,
  day,
  onPick,
  onClose,
}: {
  visible: boolean;
  day: DayKey;
  onPick: (s: StickerChoice) => void;
  onClose: () => void;
}) {
  const { colors, space, font } = useTheme();
  const ctx = usePluginContext("journal");
  const [tab, setTab] = useState<Tab>("pack");
  const [recent, setRecent] = useState<PackSticker[]>([]);
  const [defs, setDefs] = useState<StickerDef[] | null>(null);

  // Each opening reads the latest recents and what the enabled sources offer.
  useEffect(() => {
    if (!visible) return;
    let live = true;
    readRecentStickers(ctx.settings).then(
      (r) => live && setRecent(r),
      () => undefined,
    );
    const sources = ctx.plugins.stickerSources().filter((s) => s.enabled);
    Promise.all(
      sources.map((s) =>
        s.list().catch((e) => {
          console.warn(`[Journal] ${s.pluginId} couldn't list its stickers`, e);
          return [] as StickerDef[];
        }),
      ),
    ).then(
      (lists) => live && setDefs(lists.flat()),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [visible, ctx]);

  const pickPack = (s: PackSticker) => {
    onPick({ emoji: s.emoji, label: s.label, source: null });
    rememberSticker(ctx.settings, s).catch((e) => console.warn("[Journal] couldn't remember the sticker", e));
  };

  const cell = space.xxl + space.lg; // 48 dp
  const title = (text: string) => (
    <Text style={{ color: colors.textMuted, fontSize: font.small, fontWeight: "600" }}>{text}</Text>
  );
  const cellStyle = { width: cell, height: cell, alignItems: "center", justifyContent: "center" } as const;

  const packRow = (heading: string, list: PackSticker[], keyPrefix: string) => (
    <View key={keyPrefix} style={{ gap: space.xs }}>
      {title(heading)}
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {list.map((s) => (
          <Pressable
            key={`${keyPrefix}:${s.emoji}`}
            accessibilityRole="button"
            accessibilityLabel={stickerLabel(s.label)}
            onPress={() => pickPack(s)}
            style={({ pressed }) => [cellStyle, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text allowFontScaling={false} style={{ fontSize: font.title, color: colors.text }}>
              {s.emoji}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const earnedRow = (heading: string, list: StickerDef[]) =>
    list.length === 0 ? null : (
      <View key={heading} style={{ gap: space.xs }}>
        {title(heading)}
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {list.map((d, i) => (
            <Pressable
              key={`${i}:${d.id}`}
              accessibilityRole="button"
              accessibilityLabel={stickerLabel(d.label, d.tier)}
              onPress={() => onPick({ emoji: d.emoji, label: d.label, source: d.id, tier: d.tier })}
              style={({ pressed }) => [cellStyle, { opacity: pressed ? 0.6 : 1 }]}
            >
              <View
                testID={`tier-ring-${d.id}`}
                style={{
                  width: cell - space.xs,
                  height: cell - space.xs,
                  borderRadius: cell,
                  borderWidth: d.tier ? 2 : 0,
                  borderColor: d.tier ? colors.tiers[d.tier] : undefined,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text allowFontScaling={false} style={{ fontSize: font.title, color: colors.text }}>
                  {d.emoji}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    );

  const groups = trayAchievements(defs ?? [], day);

  return (
    <Sheet visible={visible} onClose={onClose} insetBottom>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <PillButton label="Pack" variant={tab === "pack" ? "filled" : "outline"} selected={tab === "pack"} onPress={() => setTab("pack")} />
        </View>
        <View style={{ flex: 1 }}>
          <PillButton
            label="Achievements"
            variant={tab === "achievements" ? "filled" : "outline"}
            selected={tab === "achievements"}
            onPress={() => setTab("achievements")}
          />
        </View>
      </View>
      {tab === "pack" ? (
        <>
          {recent.length > 0 ? packRow("Recent", recent, "recent") : null}
          {STICKER_PACK.map((g) => packRow(g.group, g.stickers, g.group))}
        </>
      ) : defs !== null && defs.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center", paddingVertical: space.xl }}>
          {NO_ACHIEVEMENTS_COPY}
        </Text>
      ) : (
        <>
          {earnedRow("Earned this day", groups.thisDay)}
          {earnedRow(groups.thisDay.length > 0 ? "Earlier" : "Earned", groups.earlier)}
        </>
      )}
    </Sheet>
  );
}
