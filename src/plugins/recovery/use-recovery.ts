import { useEffect, useState } from "react";

import { usePluginContext } from "@/core/app-provider";

import { getRecoveryService, type RecoveryService } from "./recovery-service";

export function useRecovery(): RecoveryService {
  return getRecoveryService(usePluginContext("recovery"));
}

/** A number that changes after every Recovery write: put it in an effect's deps to reload. */
export function useRecoveryVersion(): number {
  const recovery = useRecovery();
  const [version, setVersion] = useState(0);
  useEffect(() => recovery.subscribe(() => setVersion((v) => v + 1)), [recovery]);
  return version;
}
