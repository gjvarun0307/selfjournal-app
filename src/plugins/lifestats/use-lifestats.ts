import { useEffect, useState } from "react";

import { usePluginContext } from "@/core/app-provider";

import { getLifeStatsService, type LifeStatsService } from "./lifestats-service";

export function useLifeStats(): LifeStatsService {
  return getLifeStatsService(usePluginContext("lifestats"));
}

/** A number that changes after every write (gains, stats, mappings): put it in an effect's deps to reload. */
export function useLifeStatsVersion(): number {
  const lifeStats = useLifeStats();
  const [version, setVersion] = useState(0);
  useEffect(() => lifeStats.subscribe(() => setVersion((v) => v + 1)), [lifeStats]);
  return version;
}
