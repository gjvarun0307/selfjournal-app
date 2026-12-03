import { useEffect, useState } from "react";
import { useWindowDimensions } from "react-native";

import { useHost, usePluginContext } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { useJournal } from "../use-journal";
import { getCanvasService, type CanvasService } from "./canvas-service";
import type { CanvasDay } from "./types";

export function useCanvas(): CanvasService {
  const ctx = usePluginContext("journal");
  const host = useHost();
  return getCanvasService(ctx, (id) => host.entryType(id));
}

/**
 * The day's canvas, reconciled. Loads on mount and again whenever the canvas or the journal changes; a
 * result that a newer load has overtaken is dropped. Null until the first load for `day` arrives.
 */
export function useCanvasDay(day: DayKey): CanvasDay | null {
  const canvas = useCanvas();
  const journal = useJournal();
  const { width, height } = useWindowDimensions();
  const viewportUnits = width > 0 ? height / width : undefined;
  const [loaded, setLoaded] = useState<CanvasDay | null>(null);

  useEffect(() => {
    let live = true;
    let latest = 0;
    const load = () => {
      const n = ++latest;
      canvas.load(day, viewportUnits).then(
        (d) => {
          if (live && n === latest) setLoaded(d);
        },
        (e) => {
          if (live) console.warn("[Journal] could not load the canvas", e);
        },
      );
    };
    load();
    const offCanvas = canvas.subscribe(load);
    const offJournal = journal.subscribe(load);
    return () => {
      live = false;
      offCanvas();
      offJournal();
    };
  }, [canvas, journal, day, viewportUnits]);

  return loaded?.day === day ? loaded : null;
}
