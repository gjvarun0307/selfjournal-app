import { Text, View } from "react-native";

import type { DayKey } from "@/core/days/days";
import { PillButton } from "@/core/ui/pill-button";
import { useTheme } from "@/theme/use-theme";

import type { Habit } from "../types";
import { shortDate } from "@/core/days/format";
import { Sheet } from "@/core/ui/sheet";

export const STARTING_QUESTION = "Want to write a few words about starting?";
export const STARTING_BODY = "What made you want to begin? It becomes the first page of this habit's story.";

/** A habit just created, with the journal prompt chosen for it. */
export interface StartingMoment {
  habit: Habit;
  prompt: string;
}

/** Right after a habit is created (Journal on): a one-time, skippable invitation to write about starting. */
export function StartingSheet({
  moment,
  today,
  onClose,
  onWrite,
}: {
  moment: StartingMoment | null;
  today: DayKey;
  onClose: () => void;
  onWrite: (m: StartingMoment) => void;
}) {
  const { colors, space, radius, font } = useTheme();

  const habit = moment?.habit;
  return (
    <Sheet visible={moment !== null} onClose={onClose}>
      {moment && habit ? (
        <>
          <View
            style={{
              alignSelf: "flex-start",
              paddingHorizontal: space.md,
              paddingVertical: space.sm,
              borderRadius: radius.pill,
              backgroundColor: colors.tints[habit.tint],
            }}
          >
            <Text style={{ color: colors.text, fontSize: font.small, fontWeight: "600" }}>
              {`${habit.emoji} ${habit.name} · ${habit.startedOn === today ? "starts today" : `started ${shortDate(habit.startedOn, today)}`}`}
            </Text>
          </View>
          <Text style={{ color: colors.text, fontSize: font.title, fontWeight: "600", lineHeight: font.title * 1.3 }}>
            {STARTING_QUESTION}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: font.body, lineHeight: font.body * 1.4 }}>{STARTING_BODY}</Text>
          <View style={{ flexDirection: "row", gap: space.md, marginTop: space.sm }}>
            <View style={{ flex: 1 }}>
              <PillButton label="Not now" onPress={onClose} variant="outline" />
            </View>
            <View style={{ flex: 1 }}>
              <PillButton label="Write about it" onPress={() => onWrite(moment)} />
            </View>
          </View>
        </>
      ) : null}
    </Sheet>
  );
}
