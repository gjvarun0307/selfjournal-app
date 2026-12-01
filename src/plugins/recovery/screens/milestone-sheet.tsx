import { Text, View } from "react-native";

import { PillButton } from "@/core/ui/pill-button";
import { Sheet } from "@/core/ui/sheet";
import { useTheme } from "@/theme/use-theme";

import type { Behaviour } from "../types";

/** A milestone's once-only moment: the behaviour and one warm line from the milestone pool. */
export interface MilestoneMoment {
  behaviour: Behaviour;
  key: string;
  line: string;
}

export function MilestoneSheet({ moment, onClose }: { moment: MilestoneMoment | null; onClose: () => void }) {
  const { colors, space, radius, font } = useTheme();
  return (
    <Sheet visible={moment !== null} onClose={onClose}>
      {moment ? (
        <>
          <View
            style={{
              alignSelf: "flex-start",
              paddingHorizontal: space.md,
              paddingVertical: space.sm,
              borderRadius: radius.pill,
              backgroundColor: colors.surfaceAlt,
            }}
          >
            <Text style={{ color: colors.text, fontSize: font.small, fontWeight: "600" }}>
              {`${moment.behaviour.emoji} ${moment.behaviour.name}`}
            </Text>
          </View>
          <Text
            testID="milestone-line"
            style={{ color: colors.text, fontSize: font.title, fontWeight: "600", lineHeight: font.title * 1.3 }}
          >
            {moment.line}
          </Text>
          <View style={{ marginTop: space.sm }}>
            <PillButton label="Done" onPress={onClose} variant="outline" />
          </View>
        </>
      ) : null}
    </Sheet>
  );
}
