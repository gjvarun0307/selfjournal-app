import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, type Theme as NavTheme } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AppProvider } from "@/core/app-provider";
import { useNotificationRoutes } from "@/core/notifications/use-notification-routes";
import { LockGate, useAppLock } from "@/screens/lock";
import { PluginOverlays } from "@/screens/plugin-overlays";
import { useTheme } from "@/theme/use-theme";

export default function RootLayout() {
  const { colors, scheme } = useTheme();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme: NavTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.accent,
    },
  };

  // Gesture Handler needs one root view above every GestureDetector (the unlock banner's swipe).
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={navTheme}>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <AppProvider>
          <LockGate onPinReset={() => router.push("/settings/app-lock")}>
            <RootStack />
          </LockGate>
        </AppProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/** First run shows only the onboarding screen; once it's done, only the app. */
function RootStack() {
  const { colors } = useTheme();
  const { onboarded } = useAppLock();
  // A tapped reminder opens its screen (e.g. the Habits tab), behind the lock overlay if locked.
  useNotificationRoutes();
  return (
    <>
      <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="settings/index" options={{ title: "Settings" }} />
          <Stack.Screen name="settings/plugins" options={{ title: "Plugins" }} />
          <Stack.Screen name="settings/app-lock" options={{ title: "App lock" }} />
          <Stack.Screen name="settings/reminders" options={{ title: "Reminders" }} />
          <Stack.Screen name="journal/new" options={{ title: "New entry" }} />
          <Stack.Screen name="journal/edit" options={{ title: "Entry" }} />
          <Stack.Screen name="journal/[id]" options={{ title: "Entry" }} />
          <Stack.Screen name="journal/frame" options={{ title: "Entry" }} />
          <Stack.Screen name="habits/new" options={{ title: "New habit" }} />
          {/* The habit's page sets its title to the habit's name. */}
          <Stack.Screen name="habits/[id]/index" options={{ title: "" }} />
          <Stack.Screen name="habits/[id]/edit" options={{ title: "Edit habit" }} />
          <Stack.Screen name="habits/all" options={{ title: "All habits" }} />
          <Stack.Screen name="habits/win" options={{ title: "Habit win" }} />
          <Stack.Screen name="recovery/new" options={{ title: "New" }} />
          {/* The behaviour's page sets its title to the behaviour's name. */}
          <Stack.Screen name="recovery/[id]/index" options={{ title: "" }} />
          <Stack.Screen name="recovery/[id]/edit" options={{ title: "Edit" }} />
          <Stack.Screen name="recovery/archived" options={{ title: "Archived" }} />
          <Stack.Screen name="recovery/pick" options={{ title: "Which one?" }} />
          <Stack.Screen name="gamification/trophies" options={{ title: "Trophy case" }} />
          <Stack.Screen name="lifestats/index" options={{ title: "Life stats" }} />
          <Stack.Screen name="lifestats/feeds" options={{ title: "What feeds each stat" }} />
        </Stack.Protected>
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      {/* Plugins' overlays (e.g. Gamification's banner) sit above the screens but under LockGate's lock overlay. */}
      {onboarded ? <PluginOverlays /> : null}
    </>
  );
}
