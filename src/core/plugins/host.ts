import { validateEntryTypes } from "@/core/entry-types/validate";
import type { EntryTypeDefinition } from "@/core/entry-types/types";
import type { ComponentType } from "react";
import { validateRewards } from "@/core/rewards/validate";
import type { RewardSource } from "@/core/rewards/types";
import { validateLifeStats } from "@/core/lifestats/validate";
import type { LifeStatsSource } from "@/core/lifestats/types";
import type { StickerSource } from "@/core/stickers/types";
import { CORE_MIGRATIONS } from "@/core/db/core-migrations";
import { runMigrations } from "@/core/db/migrations";
import { scopedSettings } from "@/core/settings/app-settings";
import type { CoreServices, PluginContext, PluginDefinition, PluginDirectory } from "./types";

export interface PluginHostOptions {
  onError?: (err: unknown, pluginId: string) => void;
}

export class PluginHost {
  private defs = new Map<string, PluginDefinition>();
  private enabled = new Set<string>();
  private cleanups = new Map<string, () => void>();
  private subscriptions = new Map<string, Set<() => void>>();
  private contexts = new Map<string, PluginContext>();
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  /** Set while `start()` runs; resolves once every enabled plugin has activated. */
  private started: Promise<void> | null = null;
  private onError: (err: unknown, pluginId: string) => void;

  constructor(
    defs: PluginDefinition[],
    private services: CoreServices,
    opts: PluginHostOptions = {},
  ) {
    const typeIds = new Set<string>();
    for (const d of defs) {
      if (this.defs.has(d.id)) throw new Error(`Duplicate plugin id: ${d.id}`);
      if (d.entryTypes) {
        validateEntryTypes(d.id, d.entryTypes);
        for (const t of d.entryTypes) {
          if (typeIds.has(t.id)) throw new Error(`Duplicate entry type id: ${t.id}`);
          typeIds.add(t.id);
        }
      }
      if (d.rewards) validateRewards(d.id, d.rewards);
      if (d.lifeStats) validateLifeStats(d.id, d.lifeStats);
      this.defs.set(d.id, d);
      this.contexts.set(d.id, this.buildContext(d.id));
    }
    this.onError =
      opts.onError ?? ((err, id) => console.error(`[PluginHost] plugin "${id}" failed to activate`, err));
  }

  private directory: PluginDirectory = {
    rewardSources: () => this.rewardSources(),
    lifeStatsSources: () => this.lifeStatsSources(),
    stickerSources: () => this.stickerSources(),
    subscribe: (listener) => this.subscribe(listener),
  };

  private rewardSources(): RewardSource[] {
    const out: RewardSource[] = [];
    for (const d of this.defs.values()) {
      if (!d.rewards) continue;
      const rewards = d.rewards;
      out.push({
        pluginId: d.id,
        pluginName: d.name,
        enabled: this.enabled.has(d.id),
        rewards,
        measure: () => rewards.measure(this.contextFor(d.id)),
      });
    }
    return out;
  }

  private stickerSources(): StickerSource[] {
    const out: StickerSource[] = [];
    for (const d of this.defs.values()) {
      if (!d.stickers) continue;
      const stickers = d.stickers;
      out.push({
        pluginId: d.id,
        enabled: this.enabled.has(d.id),
        list: () => stickers.list(this.contextFor(d.id)),
      });
    }
    return out;
  }

  private lifeStatsSources(): LifeStatsSource[] {
    const out: LifeStatsSource[] = [];
    for (const d of this.defs.values()) {
      if (!d.lifeStats) continue;
      const lifeStats = d.lifeStats;
      out.push({
        pluginId: d.id,
        pluginName: d.name,
        enabled: this.enabled.has(d.id),
        lifeStats,
        targets: () => lifeStats.targets(this.contextFor(d.id)),
      });
    }
    return out;
  }

  /**
   * The given plugins (in plugin order). UI passes `useEnabledPlugins()`'s value: the React Compiler
   * memoizes calls on `host` (a stable object), so the result must depend on the hook's return value.
   */
  private selected(ids: readonly string[]): string[] {
    const want = new Set(ids);
    return [...this.defs.keys()].filter((id) => want.has(id));
  }

  /** Me screen sections of the given (enabled) plugins, by `order` then plugin order. */
  meSections(ids: readonly string[]): { pluginId: string; order: number; component: ComponentType }[] {
    return this.selected(ids)
      .flatMap((id) => {
        const m = this.defs.get(id)!.meSection;
        return m ? [{ pluginId: id, order: m.order, component: m.component }] : [];
      })
      .sort((x, y) => x.order - y.order);
  }

  /** Overlays of the given (enabled) plugins, in plugin order. */
  overlays(ids: readonly string[]): { pluginId: string; component: ComponentType }[] {
    return this.selected(ids).flatMap((id) => {
      const o = this.defs.get(id)!.overlay;
      return o ? [{ pluginId: id, component: o }] : [];
    });
  }

  /** The context a plugin receives. Same object on every call for an id. */
  contextFor(id: string): PluginContext {
    const ctx = this.contexts.get(id);
    if (!ctx) throw new Error(`Unknown plugin id: ${id}`);
    return ctx;
  }

  private buildContext(id: string): PluginContext {
    const { db, bus, settings, media } = this.services;
    return {
      pluginId: id,
      db,
      media,
      plugins: this.directory,
      settings: scopedSettings(settings, `plugin.${id}.`),
      bus: {
        on: (type, handler) => {
          if (!this.enabled.has(id)) return () => {};
          const off = bus.on(type, handler);
          let subs = this.subscriptions.get(id);
          if (!subs) this.subscriptions.set(id, (subs = new Set()));
          subs.add(off);
          return () => {
            subs.delete(off);
            off();
          };
        },
        emit: async (type, payload) => {
          // At boot a plugin's async start-up work can emit before later plugins have subscribed: hold it.
          if (this.started) await this.started;
          if (!this.enabled.has(id)) return;
          await bus.emit(type, payload);
        },
      },
    };
  }

  /** Serialized with setEnabled so a toggle can never interleave with boot. */
  start(): Promise<void> {
    return this.enqueue(() => this.doStart());
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async doStart(): Promise<void> {
    let release!: () => void;
    this.started = new Promise((resolve) => (release = resolve));
    try {
      await this.activateAll();
    } finally {
      this.started = null;
      release();
    }
    this.notify("start");
  }

  private notify(id: string): void {
    for (const l of [...this.listeners]) {
      try {
        l();
      } catch (err) {
        this.onError(err, id);
      }
    }
  }

  private async activateAll(): Promise<void> {
    await runMigrations(this.services.db, CORE_MIGRATIONS);
    for (const d of this.defs.values()) {
      if (d.migrations?.length) await runMigrations(this.services.db, d.migrations);
    }
    const rows = await this.services.db.all<{ id: string; enabled: number }>("SELECT id, enabled FROM plugin_state");
    const stored = new Map(rows.map((r) => [r.id, r.enabled === 1]));
    for (const id of this.defs.keys()) {
      let on = stored.get(id);
      if (on === undefined) {
        on = true;
        await this.services.db.run("INSERT INTO plugin_state (id, enabled) VALUES (?, 1)", [id]);
      }
      if (on) {
        this.enabled.add(id);
        this.activate(id);
      }
    }
  }

  isEnabled(id: string): boolean {
    return this.enabled.has(id);
  }

  list(): PluginDefinition[] {
    return [...this.defs.values()];
  }

  /** Entry types of the given (enabled) plugins, in plugin order. UI passes `useEnabledPlugins()`'s value. */
  entryTypes(ids: readonly string[]): EntryTypeDefinition[] {
    return this.selected(ids).flatMap((id) => this.defs.get(id)!.entryTypes ?? []);
  }

  /** Looks up a type across all plugins, enabled or not. */
  entryType(id: string): EntryTypeDefinition | undefined {
    for (const d of this.defs.values()) {
      const t = d.entryTypes?.find((x) => x.id === id);
      if (t) return t;
    }
    return undefined;
  }

  enabledIds(): string[] {
    return [...this.defs.keys()].filter((id) => this.enabled.has(id));
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Calls are serialized so concurrent toggles can never double-activate. */
  setEnabled(id: string, enabled: boolean): Promise<void> {
    return this.enqueue(() => this.applyEnabled(id, enabled));
  }

  private async applyEnabled(id: string, enabled: boolean): Promise<void> {
    if (!this.defs.has(id)) throw new Error(`Unknown plugin id: ${id}`);
    if (this.enabled.has(id) === enabled) return;
    await this.services.db.run(
      "INSERT INTO plugin_state (id, enabled) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled",
      [id, enabled ? 1 : 0],
    );
    if (enabled) {
      this.enabled.add(id);
      this.activate(id);
    } else {
      this.enabled.delete(id);
      this.deactivate(id);
    }
    this.notify(id);
  }

  private activate(id: string): void {
    const def = this.defs.get(id)!;
    try {
      const cleanup = def.activate?.(this.contextFor(id));
      if (cleanup) this.cleanups.set(id, cleanup);
    } catch (err) {
      this.onError(err, id);
    }
  }

  private deactivate(id: string): void {
    const cleanup = this.cleanups.get(id);
    this.cleanups.delete(id);
    try {
      cleanup?.();
    } catch (err) {
      this.onError(err, id);
    }
    for (const off of this.subscriptions.get(id) ?? []) off();
    this.subscriptions.delete(id);
  }
}
