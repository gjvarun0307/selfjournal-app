import type { LifeStatsContribution } from "./types";

export function validateLifeStats(pluginId: string, c: LifeStatsContribution): void {
  const seen = new Set<string>();
  for (const a of c.actions) {
    if (!a.id.startsWith(`${pluginId}.`)) throw new Error(`Stat action "${a.id}" must start with "${pluginId}."`);
    if (seen.has(a.id)) throw new Error(`Duplicate stat action id: ${a.id}`);
    seen.add(a.id);
    if (!Number.isInteger(a.points) || a.points <= 0) {
      throw new Error(`Stat action "${a.id}": points must be a positive integer`);
    }
  }
}
