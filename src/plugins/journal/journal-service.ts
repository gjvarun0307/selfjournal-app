import * as Crypto from "expo-crypto";

import type { Db } from "@/core/db/types";
import type { EntryLink } from "@/core/entry-links";
import type { EntryFields, EntryTypeDefinition } from "@/core/entry-types/types";
import { normalizeFields } from "@/core/entry-types/validate";
import type { PluginContext } from "@/core/plugins/types";

import type { DayKey } from "@/core/days/days";

export interface JournalEntry {
  id: string;
  day: DayKey;
  typeId: string;
  fields: EntryFields;
  photoIds: string[];
  links: EntryLink[];
  createdAt: number;
  updatedAt: number;
}
export interface EntryInput {
  day: DayKey;
  typeId: string;
  fields: EntryFields;
  photoIds: string[];
  links?: EntryLink[];
}

/** Unknown type or id, or fields that fail the type's validation. */
export class EntryInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EntryInvalidError";
  }
}

export interface JournalService {
  listDay(day: DayKey): Promise<JournalEntry[]>;
  get(id: string): Promise<JournalEntry | null>;
  create(input: EntryInput): Promise<JournalEntry>;
  update(id: string, change: { fields: EntryFields; photoIds: string[] }): Promise<JournalEntry>;
  remove(id: string): Promise<void>;
  /** Refreshes the label and emoji of every link to `pluginId`/`refId`. */
  relabelLinks(p: EntryLink): Promise<void>;
  subscribe(listener: () => void): () => void;
}

interface Row {
  id: string;
  day: string;
  type_id: string;
  fields: string;
  created_at: number;
  updated_at: number;
}

function validate(type: EntryTypeDefinition, fields: EntryFields, photoCount: number): EntryFields {
  const raw: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) raw[k] = String(v ?? "");
  const { fields: normalized, errors, empty } = normalizeFields(type, raw, photoCount);
  if (Object.keys(errors).length > 0 || empty) {
    throw new EntryInvalidError(`Entry is not valid for "${type.id}".`);
  }
  return { ...fields, ...normalized };
}

async function insertPhotos(tx: Db, entryId: string, photoIds: string[]) {
  for (let i = 0; i < photoIds.length; i++) {
    await tx.run("INSERT INTO journal_entry_photos (entry_id, media_id, position) VALUES (?, ?, ?)", [
      entryId,
      photoIds[i],
      i,
    ]);
  }
}

async function insertLinks(tx: Db, entryId: string, links: EntryLink[]) {
  for (const l of links) {
    await tx.run(
      "INSERT INTO journal_entry_links (entry_id, plugin_id, ref_id, label, emoji) VALUES (?, ?, ?, ?, ?)",
      [entryId, l.pluginId, l.refId, l.label, l.emoji],
    );
  }
}

/**
 * Listeners are kept per context, not per service: Journal's `activate` (which has no type lookup, so no
 * service) relabels links on an event, and screens subscribed to the shared service must hear about it.
 */
const listenerSets = new WeakMap<PluginContext, Set<() => void>>();

function listenersOf(ctx: PluginContext): Set<() => void> {
  let set = listenerSets.get(ctx);
  if (!set) listenerSets.set(ctx, (set = new Set()));
  return set;
}

function notifyListeners(ctx: PluginContext) {
  for (const l of [...listenersOf(ctx)]) l();
}

/** Updates the snapshot on every matching link, then tells listeners if anything changed. */
export async function relabelEntryLinks(ctx: PluginContext, p: EntryLink): Promise<void> {
  const { changes } = await ctx.db.run(
    "UPDATE journal_entry_links SET label = ?, emoji = ? WHERE plugin_id = ? AND ref_id = ?",
    [p.label, p.emoji, p.pluginId, p.refId],
  );
  if (changes > 0) notifyListeners(ctx);
}

export function createJournalService(
  ctx: PluginContext,
  lookupType: (id: string) => EntryTypeDefinition | undefined,
  opts: { now?(): number; randomId?(): string } = {},
): JournalService {
  const now = opts.now ?? Date.now;
  const randomId = opts.randomId ?? (() => Crypto.randomUUID());
  const listeners = listenersOf(ctx);
  const notify = () => notifyListeners(ctx);

  /** Runs after the change has committed: a failed photo cleanup is logged, never thrown, and listeners still hear. */
  async function afterCommit(droppedPhotoIds: string[]): Promise<void> {
    try {
      if (droppedPhotoIds.length > 0) await ctx.media.remove(droppedPhotoIds);
    } catch (e) {
      console.warn("[Journal] could not remove photos", e);
    } finally {
      notify();
    }
  }

  async function load(db: Db, rows: Row[]): Promise<JournalEntry[]> {
    const out: JournalEntry[] = [];
    for (const r of rows) {
      const photos = await db.all<{ media_id: string }>(
        "SELECT media_id FROM journal_entry_photos WHERE entry_id = ? ORDER BY position",
        [r.id],
      );
      const links = await db.all<{ plugin_id: string; ref_id: string; label: string; emoji: string }>(
        "SELECT plugin_id, ref_id, label, emoji FROM journal_entry_links WHERE entry_id = ? ORDER BY rowid",
        [r.id],
      );
      out.push({
        id: r.id,
        day: r.day,
        typeId: r.type_id,
        fields: JSON.parse(r.fields) as EntryFields,
        photoIds: photos.map((p) => p.media_id),
        links: links.map((l) => ({ pluginId: l.plugin_id, refId: l.ref_id, label: l.label, emoji: l.emoji })),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      });
    }
    return out;
  }

  async function get(id: string): Promise<JournalEntry | null> {
    const row = await ctx.db.first<Row>("SELECT * FROM journal_entries WHERE id = ?", [id]);
    return row ? (await load(ctx.db, [row]))[0] : null;
  }

  function typeOf(typeId: string): EntryTypeDefinition {
    const type = lookupType(typeId);
    if (!type) throw new EntryInvalidError(`Unknown entry type "${typeId}".`);
    return type;
  }

  return {
    async listDay(day) {
      const rows = await ctx.db.all<Row>(
        "SELECT * FROM journal_entries WHERE day = ? ORDER BY created_at, rowid",
        [day],
      );
      return load(ctx.db, rows);
    },
    get,
    async create(input) {
      const type = typeOf(input.typeId);
      const fields = validate(type, input.fields, input.photoIds.length);
      const id = randomId();
      const ts = now();
      const links = (input.links ?? []).map((l) => ({ ...l }));
      await ctx.db.transaction(async (tx) => {
        await tx.run(
          "INSERT INTO journal_entries (id, day, type_id, fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
          [id, input.day, input.typeId, JSON.stringify(fields), ts, ts],
        );
        await insertPhotos(tx, id, input.photoIds);
        await insertLinks(tx, id, links);
        await ctx.media.commit(tx, input.photoIds);
      });
      notify();
      await ctx.bus.emit("journal.entryCreated", { entryId: id, typeId: input.typeId, day: input.day, links });
      return {
        id,
        day: input.day,
        typeId: input.typeId,
        fields,
        photoIds: [...input.photoIds],
        links: links.map((l) => ({ ...l })),
        createdAt: ts,
        updatedAt: ts,
      };
    },
    async update(id, change) {
      const old = await get(id);
      if (!old) throw new EntryInvalidError(`Entry "${id}" not found.`);
      const fields = validate(typeOf(old.typeId), { ...old.fields, ...change.fields }, change.photoIds.length);
      const removed = old.photoIds.filter((p) => !change.photoIds.includes(p));
      const ts = now();
      await ctx.db.transaction(async (tx) => {
        await tx.run("UPDATE journal_entries SET fields = ?, updated_at = ? WHERE id = ?", [
          JSON.stringify(fields),
          ts,
          id,
        ]);
        await tx.run("DELETE FROM journal_entry_photos WHERE entry_id = ?", [id]);
        await insertPhotos(tx, id, change.photoIds);
        await ctx.media.commit(tx, change.photoIds);
      });
      await afterCommit(removed);
      await ctx.bus.emit("journal.entryUpdated", { entryId: id, day: old.day });
      return { ...old, fields, photoIds: [...change.photoIds], updatedAt: ts };
    },
    async remove(id) {
      const old = await get(id);
      if (!old) throw new EntryInvalidError(`Entry "${id}" not found.`);
      await ctx.db.transaction(async (tx) => {
        await tx.run("DELETE FROM journal_entry_links WHERE entry_id = ?", [id]);
        await tx.run("DELETE FROM journal_entry_photos WHERE entry_id = ?", [id]);
        // The entry's frame and linked canvas items go with it; day items stay where they are.
        await tx.run("DELETE FROM journal_canvas_items WHERE entry_id = ?", [id]);
        await tx.run("DELETE FROM journal_frames WHERE entry_id = ?", [id]);
        await tx.run("DELETE FROM journal_entries WHERE id = ?", [id]);
      });
      await afterCommit(old.photoIds);
      await ctx.bus.emit("journal.entryDeleted", { entryId: id, day: old.day, links: old.links });
    },
    relabelLinks: (p) => relabelEntryLinks(ctx, p),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const services = new WeakMap<PluginContext, JournalService>();

/** One service per context, so every screen shares the same subscribers. */
export function getJournalService(
  ctx: PluginContext,
  lookupType: (id: string) => EntryTypeDefinition | undefined,
): JournalService {
  let s = services.get(ctx);
  if (!s) services.set(ctx, (s = createJournalService(ctx, lookupType)));
  return s;
}
