import { useLocalSearchParams } from "expo-router";

import { JournalDayScreen } from "@/plugins/journal/screens/day-screen";

export default function JournalTab() {
  const { day } = useLocalSearchParams<{ day?: string }>();
  return <JournalDayScreen initialDay={day} />;
}
