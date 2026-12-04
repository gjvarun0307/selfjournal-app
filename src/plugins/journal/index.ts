import type { PluginDefinition } from "@/core/plugins/types";

import type { DayKey } from "@/core/days/days";
import type { EntryLink } from "@/core/entry-links";
import { journalEntryTypes } from "./entry-types";
import { expoNotifier } from "@/core/notifications/notifier";
import { relabelEntryLinks } from "./journal-service";
import { journalLifeStats } from "./lifestats";
import { journalRewards } from "./rewards";
import { DEFAULT_REMINDER, REMINDER_ID, syncReminder } from "./reminder";

declare module "@/core/events/types" {
  interface AppEvents {
    "journal.entryCreated": { entryId: string; typeId: string; day: DayKey; links: EntryLink[] };
    "journal.entryDeleted": { entryId: string; day: DayKey; links: EntryLink[] };
    /** An entry's fields or photos changed and the change has committed. */
    "journal.entryUpdated": { entryId: string; day: DayKey };
  }
}

export const journalPlugin: PluginDefinition = {
  id: "journal",
  name: "Journal",
  description: "A page for each day, with notes, photos, stickers and tape.",
  icon: "book",
  tab: { route: "index", title: "Journal", icon: "book", order: 10 },
  entryTypes: journalEntryTypes,
  rewards: journalRewards,
  lifeStats: journalLifeStats,
  reminder: {
    title: "Journal",
    note: "A gentle nudge to check in each day",
    defaults: DEFAULT_REMINDER,
    sync: (ctx) => syncReminder(ctx.settings, expoNotifier).then(() => undefined),
  },
  activate(ctx) {
    ctx.bus.on("entryLink.labelChanged", (p) => relabelEntryLinks(ctx, p));
    syncReminder(ctx.settings, expoNotifier).catch((e) => console.warn("Could not sync the daily reminder", e));
    return () => {
      expoNotifier.cancel(REMINDER_ID).catch((e) => console.warn("Could not cancel the daily reminder", e));
    };
  },
  migrations: [
    {
      id: "journal:001",
      up: `CREATE TABLE journal_entries (id TEXT PRIMARY KEY, day TEXT NOT NULL, type_id TEXT NOT NULL,
  fields TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX journal_entries_day ON journal_entries (day, created_at);
CREATE TABLE journal_entry_photos (entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (entry_id, media_id));`,
    },
    {
      id: "journal:002",
      up: `CREATE TABLE journal_entry_links (entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  plugin_id TEXT NOT NULL, ref_id TEXT NOT NULL, label TEXT NOT NULL, emoji TEXT NOT NULL,
  PRIMARY KEY (entry_id, plugin_id, ref_id));
CREATE INDEX journal_entry_links_ref ON journal_entry_links (plugin_id, ref_id);`,
    },
    {
      // Canvas (Plan 7a). A links item's source is '' so the unique index covers it.
      id: "journal:003",
      up: `CREATE TABLE journal_frames (entry_id TEXT PRIMARY KEY REFERENCES journal_entries(id) ON DELETE CASCADE,
  day TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
  sized INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX journal_frames_day ON journal_frames (day);
CREATE TABLE journal_canvas_items (id TEXT PRIMARY KEY, day TEXT NOT NULL, entry_id TEXT, kind TEXT NOT NULL,
  source TEXT, body TEXT, style TEXT NOT NULL DEFAULT '{}', x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL,
  h REAL NOT NULL, rotation REAL NOT NULL DEFAULT 0, font REAL, z INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0,
  touched INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX journal_canvas_items_day ON journal_canvas_items (day, z);
CREATE UNIQUE INDEX journal_canvas_items_linked ON journal_canvas_items (entry_id, kind, source) WHERE entry_id IS NOT NULL;`,
    },
  ],
};
