import { router, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";

import { HabitsTabScreen } from "@/plugins/habits/screens/habits-tab-screen";

export default function HabitsTab() {
  // `started=<id>` arrives once from the new-habit form; clear it so it isn't shown again.
  const { started } = useLocalSearchParams<{ started?: string }>();
  const clearStarted = useCallback(() => router.setParams({ started: undefined }), []);
  return <HabitsTabScreen started={started} onStartedShown={clearStarted} />;
}
