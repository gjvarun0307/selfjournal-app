import { useLocalSearchParams } from "expo-router";

import { HabitFormScreen } from "@/plugins/habits/screens/habit-form-screen";

export default function EditHabitRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <HabitFormScreen mode={{ kind: "edit", id }} />;
}
