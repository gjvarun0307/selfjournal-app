import { useLocalSearchParams } from "expo-router";

import { HabitScreen } from "@/plugins/habits/screens/habit-screen";

export default function HabitRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <HabitScreen id={id} />;
}
