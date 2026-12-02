import { useEffect, useState } from "react";

import { usePluginContext } from "@/core/app-provider";

import { getGamificationService, type GamificationService } from "./gamification-service";

export function useGamification(): GamificationService {
  return getGamificationService(usePluginContext("gamification"));
}

/** A number that changes after every award or new celebration: put it in an effect's deps to reload. */
export function useGamificationVersion(): number {
  const gamification = useGamification();
  const [version, setVersion] = useState(0);
  useEffect(() => gamification.subscribe(() => setVersion((v) => v + 1)), [gamification]);
  return version;
}
