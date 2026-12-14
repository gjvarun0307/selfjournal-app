import type { DayKey } from "@/core/days/days";
import type { PluginContext } from "@/core/plugins/types";
import type { Tier } from "@/core/rewards/types";

/** A sticker a plugin offers for the Journal canvas's sticker tray. */
export interface StickerDef {
  id: string;
  emoji: string;
  label: string;
  tier?: Tier;
  /** The day it was earned; the tray lists "Earned this day" first. */
  day?: DayKey;
}

export interface StickerContribution {
  list(ctx: PluginContext): Promise<StickerDef[]>;
}

export interface StickerSource {
  pluginId: string;
  enabled: boolean;
  /** Runs with the contributing plugin's own context. */
  list(): Promise<StickerDef[]>;
}
