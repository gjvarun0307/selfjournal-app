import type { PluginDefinition } from "@/core/plugins/types";

/** Enabled plugins that contribute a reminder, in tab order (plugins without a tab last). */
export function reminderContributors(defs: PluginDefinition[], enabledIds: string[]): PluginDefinition[] {
  const enabled = new Set(enabledIds);
  return defs
    .filter((d) => d.reminder && enabled.has(d.id))
    .sort((a, b) => (a.tab?.order ?? Infinity) - (b.tab?.order ?? Infinity));
}
