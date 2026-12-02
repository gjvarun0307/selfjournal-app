import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { PillButton } from "@/core/ui/pill-button";
import { useTheme } from "@/theme/use-theme";

import type { Behaviour } from "../types";
import { useRecovery, useRecoveryVersion } from "../use-recovery";

export const ARCHIVED_EMPTY_COPY = "Nothing archived.";

/** Archived behaviours, everything kept. Unarchive puts one back on the Recovery tab. */
export function ArchivedScreen() {
  const { colors, space, radius, font } = useTheme();
  const recovery = useRecovery();
  const version = useRecoveryVersion();
  const [list, setList] = useState<Behaviour[] | null>(null);

  useEffect(() => {
    let live = true;
    recovery
      .list({ includeArchived: true })
      .then((all) => {
        if (live) setList(all.filter((b) => b.archivedAt !== null));
      })
      .catch((e: unknown) => console.warn("[Recovery] couldn't load archived", e));
    return () => {
      live = false;
    };
  }, [recovery, version]);

  const unarchive = (b: Behaviour) => {
    recovery.setArchived(b.id, false).catch((e: unknown) => console.warn("[Recovery] couldn't unarchive", e));
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }}
    >
      {list === null ? null : list.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center", paddingTop: space.xl }}>
          {ARCHIVED_EMPTY_COPY}
        </Text>
      ) : (
        list.map((b) => (
          <View
            key={b.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: space.md,
              padding: space.lg,
              borderRadius: radius.md,
              borderCurve: "continuous",
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <Text style={{ flex: 1, color: colors.text, fontSize: font.body, fontWeight: "600" }}>{`${b.emoji} ${b.name}`}</Text>
            <View>
              <PillButton
                label="Unarchive"
                variant="outline"
                accessibilityLabel={`Unarchive ${b.name}`}
                onPress={() => unarchive(b)}
              />
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}
