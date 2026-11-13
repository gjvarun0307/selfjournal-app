import { useLocalSearchParams } from "expo-router";

import { dayKey } from "@/core/days/days";
import { WinPickerScreen } from "@/plugins/habits/screens/win-picker-screen";

/** Journal's "Habit win" starts here with `?day=`; without one, it's for today. */
export default function HabitWinRoute() {
  const { day } = useLocalSearchParams<{ day?: string }>();
  return <WinPickerScreen day={day || dayKey(new Date())} />;
}
