import { StyleSheet, View } from "react-native";

import { useEnabledPlugins, useHost } from "@/core/app-provider";

/**
 * Each enabled plugin's overlay (e.g. Gamification's banner), drawn above the app's screens.
 * Touches pass through the layer; render it inside the lock gate so the lock overlay covers it.
 */
export function PluginOverlays() {
  const host = useHost();
  // The overlays depend on the hook's ids, so they follow a plugin's switch (React Compiler memoizes on inputs).
  const enabledIds = useEnabledPlugins();
  const overlays = host.overlays(enabledIds);
  if (overlays.length === 0) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {overlays.map(({ pluginId, component: Overlay }) => (
        <Overlay key={pluginId} />
      ))}
    </View>
  );
}
