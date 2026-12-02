import { router } from "expo-router";
import { ScrollView } from "react-native";

import { useEnabledPlugins, useHost } from "@/core/app-provider";
import { SettingsRow } from "@/screens/settings/settings-row";
import { useTheme } from "@/theme/use-theme";

/** The Me tab: each enabled plugin's section by `order`, then Settings. */
export function MeScreen() {
  const host = useHost();
  // Re-renders when a plugin is switched on or off, so its section comes and goes.
  useEnabledPlugins();
  const { colors, space } = useTheme();
  const sections = host.meSections();
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}
    >
      {sections.map(({ pluginId, component: Section }) => (
        <Section key={pluginId} />
      ))}
      <SettingsRow icon="settings-outline" title="Settings" onPress={() => router.push("/settings")} />
    </ScrollView>
  );
}
