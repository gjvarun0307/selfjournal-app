import type { Href } from "expo-router";

import type { DayKey } from "@/core/days/days";

/** A journal entry's pointer to something another plugin owns, e.g. a habit. `label`/`emoji` are a snapshot for the chip. */
export interface EntryLink {
  pluginId: string;
  refId: string;
  label: string;
  emoji: string;
}

/** Public contract of `/journal/edit` for starting a new entry. Any plugin may build it. */
export interface NewEntryParams {
  typeId: string;
  day: DayKey;
  /** Initial raw field values by field key. */
  prefill?: Record<string, string>;
  /** Saved with the entry. */
  link?: EntryLink;
  /** Placeholder for the type's first long-text field. */
  prompt?: string;
  /** Where to go after saving. Defaults to "/". */
  returnTo?: string;
}

declare module "@/core/events/types" {
  interface AppEvents {
    /** The owner of a link renamed it: Journal refreshes its chip snapshots. */
    "entryLink.labelChanged": { pluginId: string; refId: string; label: string; emoji: string };
  }
}

/** `prefill` and `link` travel JSON-encoded, so every param is a plain string. */
export function newEntryHref(p: NewEntryParams): { pathname: "/journal/edit"; params: Record<string, string> } {
  const params: Record<string, string> = { typeId: p.typeId, day: p.day };
  if (p.prefill) params.prefill = JSON.stringify(p.prefill);
  if (p.link) params.link = JSON.stringify(p.link);
  if (p.prompt !== undefined) params.prompt = p.prompt;
  if (p.returnTo !== undefined) params.returnTo = p.returnTo;
  return { pathname: "/journal/edit", params };
}

type RawParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function json(v: string | undefined): unknown {
  if (v === undefined) return undefined;
  try {
    return JSON.parse(v);
  } catch {
    return undefined;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parsePrefill(v: unknown): Record<string, string> | undefined {
  if (!isRecord(v) || !Object.values(v).every((x) => typeof x === "string")) return undefined;
  return v as Record<string, string>;
}

function parseLink(v: unknown): EntryLink | undefined {
  if (!isRecord(v)) return undefined;
  const { pluginId, refId, label, emoji } = v;
  if (typeof pluginId !== "string" || typeof refId !== "string" || typeof label !== "string" || typeof emoji !== "string") {
    return undefined;
  }
  return { pluginId, refId, label, emoji };
}

/** Reads route params back. A malformed optional param is dropped, never thrown; no `typeId` or `day` gives `null`. */
export function parseNewEntryParams(raw: RawParams): NewEntryParams | null {
  const typeId = one(raw.typeId);
  const day = one(raw.day);
  if (!typeId || !day) return null;
  const out: NewEntryParams = { typeId, day };
  const prefill = parsePrefill(json(one(raw.prefill)));
  if (prefill) out.prefill = prefill;
  const link = parseLink(json(one(raw.link)));
  if (link) out.link = link;
  const prompt = one(raw.prompt);
  if (prompt !== undefined) out.prompt = prompt;
  const returnTo = one(raw.returnTo);
  if (returnTo !== undefined) out.returnTo = returnTo;
  return out;
}

/**
 * `returnTo` and `startRoute` are plain strings another plugin chose, so typed routes can't check them.
 * This is the one place that cast happens.
 */
export function routeHref(pathname: string, params?: Record<string, string>): Href {
  return (params ? { pathname, params } : pathname) as Href;
}
