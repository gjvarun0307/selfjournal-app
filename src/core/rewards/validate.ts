import type { RewardsContribution } from "./types";

const isPositiveInt = (n: number) => Number.isInteger(n) && n > 0;

export function validateRewards(pluginId: string, r: RewardsContribution): void {
  const seen = new Set<string>();
  const claim = (id: string, what: string) => {
    if (!id.startsWith(`${pluginId}.`)) throw new Error(`${what} "${id}" must start with "${pluginId}."`);
    if (seen.has(id)) throw new Error(`Duplicate reward id: ${id}`);
    seen.add(id);
  };
  for (const x of r.xp) {
    claim(x.id, "XP rule");
    if (!isPositiveInt(x.xp)) throw new Error(`XP rule "${x.id}": xp must be a positive integer`);
  }
  for (const a of r.achievements) {
    if (a.id === `${pluginId}.platinum`) throw new Error(`Achievement id "${a.id}" is reserved for platinum`);
    claim(a.id, "Achievement");
    if (!isPositiveInt(a.target)) throw new Error(`Achievement "${a.id}": target must be a positive integer`);
    if (!a.measure) throw new Error(`Achievement "${a.id}": measure must not be empty`);
  }
}
