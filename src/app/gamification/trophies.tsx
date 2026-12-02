import { Text } from "react-native";

import { useTheme } from "@/theme/use-theme";

// Placeholder until the trophy case screen lands (Plan 5, Task 8).
export default function TrophiesRoute() {
  const { colors, space, font } = useTheme();
  return <Text style={{ color: colors.textMuted, fontSize: font.body, padding: space.lg }}>Trophy case</Text>;
}
