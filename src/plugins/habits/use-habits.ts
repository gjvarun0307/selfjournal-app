import { useEffect, useState } from "react";

import { usePluginContext } from "@/core/app-provider";

import { getHabitsService, type HabitsService } from "./habits-service";

export function useHabits(): HabitsService {
  return getHabitsService(usePluginContext("habits"));
}

/** A number that changes after every Habits write: put it in an effect's deps to reload. */
export function useHabitsVersion(): number {
  const habits = useHabits();
  const [version, setVersion] = useState(0);
  useEffect(() => habits.subscribe(() => setVersion((v) => v + 1)), [habits]);
  return version;
}
