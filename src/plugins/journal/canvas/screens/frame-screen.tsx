import { Stack, router } from "expo-router";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";

import { useHost } from "@/core/app-provider";
import { PillButton } from "@/core/ui/pill-button";
import { useTheme } from "@/theme/use-theme";
import { useJournal } from "../../use-journal";
import { ENTRY_MISSING_COPY } from "../../screens/entry-detail-screen";
import { useCanvas, useCanvasDay } from "../use-canvas";
import { CanvasPage } from "./canvas-page";
import { useEffect, useState } from "react";
import type { JournalEntry } from "../../journal-service";

/** The entry's day, loaded so the canvas reconciles; null until it arrives. */
function FrameBody({ entry }: { entry: JournalEntry }) {
  const { space, colors, font } = useTheme();
  const canvas = useCanvas();
  const { width } = useWindowDimensions();
  const day = useCanvasDay(entry.day);
  const frame = day?.frames.find((f) => f.entryId === entry.id);
  const openDay = () => {
    canvas.setView("canvas").then(
      () => router.dismissTo({ pathname: "/", params: { day: entry.day } }),
      (e) => console.warn("[Journal] could not save the view", e),
    );
  };
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.lg, gap: space.lg }}
    >
      {day && frame ? (
        <CanvasPage day={day} widthPx={width - 2 * space.lg} crop={frame} />
      ) : day ? (
        <Text style={{ color: colors.textMuted, fontSize: font.body }}>{ENTRY_MISSING_COPY}</Text>
      ) : null}
      <View>
        <PillButton label="Open the day's canvas" onPress={openDay} />
      </View>
    </ScrollView>
  );
}

export function FrameScreen({ id }: { id: string }) {
  const { colors, space, font } = useTheme();
  const host = useHost();
  const journal = useJournal();
  const [loaded, setLoaded] = useState<{ id: string; entry: JournalEntry | null } | null>(null);

  useEffect(() => {
    let live = true;
    journal.get(id).then(
      (entry) => live && setLoaded({ id, entry }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [journal, id]);

  const entry = loaded?.id === id ? loaded.entry : undefined;
  const title = (entry && host.entryType(entry.typeId)?.name) ?? "Entry";

  if (entry === undefined) {
    return <View style={{ flex: 1, backgroundColor: colors.background }}><Stack.Screen options={{ title: "Entry" }} /></View>;
  }
  if (entry === null) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", padding: space.xl }}>
        <Stack.Screen options={{ title: "Entry" }} />
        <Text style={{ color: colors.textMuted, fontSize: font.body, textAlign: "center" }}>{ENTRY_MISSING_COPY}</Text>
      </View>
    );
  }
  return (
    <>
      <Stack.Screen options={{ title }} />
      <FrameBody entry={entry} />
    </>
  );
}
