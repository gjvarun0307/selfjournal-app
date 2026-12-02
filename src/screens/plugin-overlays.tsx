import { StyleSheet, View } from "react-native";

import { useEnabledPlugins, useHost } from "@/core/app-provider";

/**
 * Each enabled plugin's overlay (e.g. Gamification's banner), drawn above the app's screens.
 * Touches pass through the layer; render it inside the lock gate so the lock overlay covers it.
 */
export function PluginOverlays() {
  const host = useHost();
  // Re-renders when a plugin is switched on or off.
  useEnabledPlugins();
  const overlays = host.overlays();
  if (overlays.length === 0) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {overlays.map(({ pluginId, component: Overlay }) => (
        <Overlay key={pluginId} />
      ))}
    </View>
  );
}
