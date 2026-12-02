import { router } from "expo-router";
import { ScrollView } from "react-native";

import { useEnabledPlugins, useHost } from "@/core/app-provider";
import { SettingsRow } from "@/screens/settings/settings-row";
import { useTheme } from "@/theme/use-theme";

/** The Me tab: each enabled plugin's section by `order`, then Settings. */
export function MeScreen() {
  const host = useHost();
  // The sections depend on the hook's ids, so they come and go with a plugin's switch (React Compiler memoizes on inputs).
  const enabledIds = useEnabledPlugins();
  const { colors, space } = useTheme();
  const sections = host.meSections(enabledIds);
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
