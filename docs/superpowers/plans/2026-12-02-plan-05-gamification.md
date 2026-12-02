# Plan 5: Gamification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working Gamification plugin. Journal, Habits and Recovery earn XP at most once per action (back-dated actions only within 7 days), XP adds up to a level, each plugin contributes achievements that are checked against its stored history (bronze/silver/gold, some hidden, a platinum per plugin from its visible ones), a quiet banner announces each unlock and level-up, and the Me tab shows level, XP and a way into the trophy case.

**Architecture:**
- **Recovery fixes and boot order first:** Recovery's clean-day catch-up edges are fixed (Plan 4 M5), and the host holds every plugin's events until all enabled plugins are activated.
- **A core rewards contract:** `PluginDefinition.rewards` (XP rules, achievements, a `measure` function over the plugin's own tables, re-check triggers); a read-only `ctx.plugins` directory lets Gamification see every plugin's contribution without importing it. `meSection` and `overlay` contributions let a plugin draw on the Me tab and above the app (under the lock).
- **Gamification** owns a permanent award log and best-so-far progress (`gamification:001`), a single-queue service that awards XP, checks achievements, unlocks platinum, computes the level and buffers celebrations; screens: Me section, trophy case, unlock banner.

**Tech Stack:** The existing stack (Expo SDK 58, Expo Router, TypeScript, Jest/jest-expo, better-sqlite3 in tests). Also used: `react-native-reanimated` (banner motion, `useReducedMotion`), `expo-haptics`, `react-native-safe-area-context`. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-02-gamification-design.md` (approved; every § below refers to it). Parent: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` §4, §5, §9. Handoffs: `docs/superpowers/plans/2026-12-01-plan-04-outcome.md` ("Must do at the start of Plan 5", Deferred M5) and Plan 3's M-7.

## Decisions in this plan (check these)

| # | Decision | Alternative |
|---|---|---|
| D1 | Boot order (§5): the host's context `emit` awaits a `started` promise that resolves after `doStart` has activated every enabled plugin. No plugin changes. | A new `ready` hook on every plugin (more surface; easy to forget). |
| D2 | Archived windows are stored (`recovery:003`, `recovery_archived_ranges`), so `removeSlip` never emits `cleanDay` for a day inside a past or current archived window. | Guess from timestamps (only the latest window is knowable). |
| D3 | Rewards contract in `src/core/rewards/types.ts`; the host validates it like entry types and exposes it through `ctx.plugins.rewardSources()` (every plugin, with `enabled`). Gamification subscribes to the events of every rule; events of turned-off plugins never fire (the host gates emits). | Hand Gamification the host itself (too much power). |
| D4 | Award keys: XP `xp:<ruleId>:<rule.key(payload)>`; unlocks `unlock:<achievementId>`. Platinum ids are `<pluginId>.platinum`. One row per award; total XP is `SUM(xp)`. | Separate XP and unlock tables (two sums, two "at most once" paths). |
| D5 | Gamification handles events off the emitter's path: handlers enqueue work on the service's single queue and return. `gamificationSettled()` resolves when the queue is empty (tests and the banner use it). | Await inside the handler (a slow check would slow every tick). |
| D6 | Journal emits a new `journal.entryUpdated { entryId, day }` after an edit commits (a photo added on edit re-checks "Picture this"). | Wait for the next foreground re-check. |
| D7 | Celebrations (unlocks, level-ups) are buffered in the service until the overlay takes them, so unlocks found at boot still show once the app is unlocked. Collapse: 3 or more unlocks waiting → one "🏆 N trophies unlocked"; several level-ups → only the highest. | Drop celebrations nobody was listening for. |
| D8 | Trophy case route: `/gamification/trophies` (`src/app/gamification/trophies.tsx`), following the per-plugin folder map. | `/trophies` at the root. |

## Global Constraints

- Android first; no web; no `.web.tsx`. Local-only, SQLCipher DB. **No network calls.**
- Colours, spacing, radii, fonts only from `src/theme/tokens.ts` (new `tiers` tokens: muted bronze, silver, gold, platinum in light and dark). No colour literals. No red.
- XP, levels and achievements **only go up**: no award row is ever updated or deleted; untick, slip, slip removal, entry deletion and archiving never take anything away (§2).
- At most once per action: XP keyed per D4; re-sent events (Plan 3 M-7, Recovery's `cleanDay` after `slipRemoved`) award nothing new.
- **No back-pay:** XP only for events that arrive while Gamification is on. Back-dated habit ticks and journal entries earn XP only if their day is today or one of the 6 days before (`pastDays: 7`); weekly goals if the week's last day is in that window; Recovery clean days and milestones have no window (§7).
- Platinum = all **non-hidden** achievements of that plugin (§6, user decision).
- XP values (§7): journal entry 10 (cap 3 per entry day), habit done 10, weekly goal 20, recovery clean day 10, recovery milestone 50, unlock bronze 20 · silver 50 · gold 100 · platinum 300. Level curve: total XP to reach level L = `25 × L × (L − 1)`; start at level 1; no cap.
- Copy: calm, warm; no exclamation-mark runs, no "Amazing!!!", no "streak", no guilt. No notifications about XP or trophies.
- Plugins never import another plugin's internals; Gamification imports nothing from `src/plugins/{journal,habits,recovery}` (tests included, except the host + `ALL_PLUGINS` harness).
- Inside `db.transaction(async tx => …)` use only `tx`; emit events only after commit.
- No RN `Modal`/`Alert`. The banner renders inside `LockGate`'s children so the lock overlay covers it.
- Migration ids `<owner>:NNN`; never edit an applied one (`recovery:003`, `gamification:001` are new).
- After adding a route file, start Metro once on port **8082** to regenerate `.expo/types/router.d.ts`, then run `tsc`.
- Load the relevant installed skills before UI work (`expo:expo-router`, `expo:expo-native-ui`, `expo:expo-design-system`, `expo:expo-animation`) and `superpowers:test-driven-development`. Check Expo APIs against the SDK 58 docs, never from memory.
- **Do not run `npx expo lint`** (it installs ESLint and writes a config; ESLint setup is a separate deferred task).
- Commit messages: plain conventional commits, **no trailers**.
- File names kebab-case; tests colocated as `*.test.ts(x)`. Jest runs in `Europe/London`.

## Review Focus

1. **The same action twice.** Untick then re-tick, a slip removed (which re-sends `cleanDay`), two quick ticks, the same event delivered twice: exactly one award each. Test: Task 4 (`habit.completed` ×2 same key → one row; `cleanDay` after `slipRemoved` → no new row).
2. **The 7-day window at its edges.** A tick for 6 days ago earns 10 XP; 7 days ago earns 0 but still counts toward "Fifty ticks"; a clean day 30 days back (catch-up after a long absence) still earns. Test: Task 4.
3. **Gamification off, then on.** Ticks while off earn nothing; on re-enable, trophies the history qualifies for unlock with their tier XP, and their banners collapse into one. Test: Task 4 (XP and unlocks), Task 9 (collapse).
4. **Unlocks while the app is locked.** No banner draws over the lock screen; queued banners show after unlocking. Test: Task 9.
5. **One plugin's measure fails.** A throwing `measure` (e.g. a DB error) is logged; other plugins are still checked; nothing half-unlocks. Test: Task 4.

---

## File Structure

```
src/
  core/
    plugins/host.ts (+test)          # D1 started gate; rewards validation; ctx.plugins directory; meSections/overlays
    plugins/types.ts                 # PluginDefinition.rewards / meSection / overlay; PluginContext.plugins
    rewards/types.ts                 # XpRule, AchievementDef, RewardsContribution, RewardSource, Tier, xpRule()
    rewards/validate.ts (+test)      # id/shape checks
  screens/me/me-screen.tsx (+test)   # core Me tab: enabled plugins' sections + Settings row
  screens/plugin-overlays.tsx        # renders enabled plugins' overlays
  theme/tokens.ts                    # + tiers
  plugins/
    recovery/ recovery-service.ts (+test) index.ts (recovery:003; rewards)  rewards.ts (+test)
    journal/  journal-service.ts (entryUpdated) index.ts (rewards)  rewards.ts (+test)
    habits/   index.ts (rewards)  rewards.ts (+test)
    gamification/
      index.ts (+test)               # definition, gamification:001, activate, meSection, overlay
      levels.ts (+test)  banners.ts (+test)  platinum.ts (+test)
      gamification-service.ts (+test)  use-gamification.ts
      screens/ me-section.tsx  trophy-case-screen.tsx  unlock-banner.tsx (+tests)
  app/
    (tabs)/me.tsx  gamification/trophies.tsx  _layout.tsx (+ route, overlays)
```

---

### Task 1: Recovery catch-up edges and the boot order

**Files:**
- Modify: `src/core/plugins/host.ts` (+ `host.test.ts`), `src/plugins/recovery/recovery-service.ts` (+test), `src/plugins/recovery/index.ts` (migration `recovery:003`), `src/plugins/recovery/wins.ts` (+test) if `cleanDaysToEmit` needs the ranges

**Interfaces:**
- Produces:
  - Host: emits from any plugin context made while `start()` is running are delivered only after every enabled plugin's `activate` has run (D1). `setEnabled` is unaffected.
  - Migration `recovery:003`: `CREATE TABLE recovery_archived_ranges (behaviour_id TEXT NOT NULL, from_day TEXT NOT NULL, until_day TEXT NOT NULL, PRIMARY KEY (behaviour_id, from_day));` `remove(id)` deletes its rows.
  - `clean_emitted_through` now means "processed through": after a catch-up it is **yesterday** for every non-archived behaviour, even when the last days were slips.
  - `setArchived(id, true)` runs the catch-up first (through the per-context chain), then archives. `setArchived(id, false)` inserts a range `[dayKey(archived_at), yesterday]` (skip if from > until) and sets the marker to yesterday.
  - `logSlip` and `removeSlip` run through the same per-context chain as `catchUp` (one at a time per context).
  - `removeSlip` emits `recovery.cleanDay` only if the day is processed (`createdOn <= day <= marker`, `day >= startedOn`), the behaviour is **not archived**, and no archived range contains the day.

- [ ] **Step 1: Write the failing tests.**
  - `host.test.ts`: "events emitted during start reach plugins activated later": plugin `a` (first) does `await ctx.db.run(...)` then `ctx.bus.emit("test.ping", { n: 1 })` from `activate`; plugin `b` (second) subscribes in `activate`; with a fresh DB (first launch, so the host awaits `plugin_state` inserts between activations), after `await host.start()` and a flush, `b` received `{ n: 1 }`.
  - `recovery-service.test.ts` (today `2026-12-01`, injected):
    - Slips on `2026-11-29` and `2026-11-30`, catch-up → marker `2026-11-30`; `removeSlip("2026-11-30")` → `slipRemoved` then `cleanDay` for `2026-11-30`.
    - Archive on `2026-12-01` with days owed since `2026-11-25` → those days are emitted before archiving.
    - Archived `2026-11-10`, unarchived `2026-11-20` (inject today per step); a slip logged for `2026-11-15` then removed → `slipRemoved` and **no** `cleanDay`; same while still archived → no `cleanDay`.
    - `logSlip` started while a `catchUp` over 400 days is running → the slip day is never emitted as `cleanDay`.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/core/plugins/host src/plugins/recovery/recovery-service` (expected: FAIL).
- [ ] **Step 3: Implement** the host gate (a `started` promise set in `doStart`; context `emit` awaits it when start is in progress) and the Recovery changes above.
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "fix(recovery): clean-day catch-up edges; host delivers boot-time events after every plugin activates"`

---

### Task 2: The rewards contract and the plugin directory

**Files:**
- Create: `src/core/rewards/types.ts`, `src/core/rewards/validate.ts` (+test)
- Modify: `src/core/plugins/types.ts`, `src/core/plugins/host.ts` (+test), `CONTRIBUTING.md` (new "Contributing rewards" section)

**Interfaces:**
- Produces (`src/core/rewards/types.ts`):
  ```ts
  export type Tier = "bronze" | "silver" | "gold" | "platinum";
  export interface XpRule<K extends keyof AppEvents = keyof AppEvents> {
    id: string;                       // "<pluginId>.<name>", e.g. "habits.done"
    event: K;
    xp: number;                       // > 0, integer
    key(p: AppEvents[K]): string;     // unique per action within the rule, e.g. `${habitId}:${day}`
    day?(p: AppEvents[K]): DayKey;    // the day the action belongs to; default: today
    dailyCap?: number;                // max awards of this rule per `day`
    pastDays?: number;                // award only if day >= today - (pastDays - 1)
  }
  export function xpRule<K extends keyof AppEvents>(r: XpRule<K>): XpRule; // typed helper, returns r widened
  export interface AchievementDef {
    id: string;                       // "<pluginId>.<name>", never "<pluginId>.platinum"
    title: string; description: string; icon: string;   // icon: one emoji
    tier: Exclude<Tier, "platinum">;
    hidden?: boolean;
    measure: string; target: number;  // unlocked when best(measure) >= target; target >= 1
  }
  export interface RewardsContribution {
    xp: XpRule[];
    achievements: AchievementDef[];
    recheckOn?: (keyof AppEvents)[];
    measure(ctx: PluginContext): Promise<Record<string, number>>;
    platinum?: { title: string; description: string; icon: string };
  }
  export interface RewardSource {
    pluginId: string; pluginName: string; enabled: boolean;
    rewards: RewardsContribution;
    measure(): Promise<Record<string, number>>;   // bound to the plugin's own context
  }
  ```
- `validateRewards(pluginId, r: RewardsContribution): void` throws on: id not prefixed `<pluginId>.`, duplicate ids, `<pluginId>.platinum` declared, `xp`/`target` not a positive integer, an achievement whose `measure` is empty.
- `PluginDefinition` gains `rewards?: RewardsContribution`, `meSection?: { order: number; component: ComponentType }`, `overlay?: ComponentType`.
- `PluginContext` gains `plugins: PluginDirectory`:
  ```ts
  export interface PluginDirectory {
    rewardSources(): RewardSource[];          // every plugin with `rewards`, in plugin order, with `enabled`
    subscribe(listener: () => void): () => void;  // after any plugin is turned on or off
  }
  ```
- Host: `meSections(): { pluginId: string; order: number; component: ComponentType }[]` and `overlays(): { pluginId: string; component: ComponentType }[]` for enabled plugins (sorted by `order`, then plugin order). The constructor runs `validateRewards`.

- [ ] **Step 1: Write the failing tests.**
  - `validate.test.ts`: each throw case above; a valid contribution passes.
  - `host.test.ts`: `rewardSources()` lists plugins with `rewards`, `enabled` follows `setEnabled`; `measure()` receives that plugin's context (`ctx.pluginId === "a"`); `plugins.subscribe` fires after `setEnabled`; `meSections()`/`overlays()` include only enabled plugins, sorted by `order`; a constructor with an invalid `rewards` throws.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/core/rewards src/core/plugins/host` (expected: FAIL).
- [ ] **Step 3: Implement** the types, the validator, the directory on every context, and the two host lists. Document `rewards` (rule fields, award keys, `pastDays`, `dailyCap`, `measure` reads only your own tables, best-so-far, platinum from non-hidden, no cross-plugin achievements), `meSection` and `overlay` in `CONTRIBUTING.md`.
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(core): rewards contract, plugin directory, Me sections and overlays"`

---

### Task 3: Gamification pure logic

**Files:**
- Create: `src/plugins/gamification/levels.ts`, `platinum.ts`, `banners.ts` (+tests)

**Interfaces:**
- Produces:
  - `xpForLevel(level: number): number` = `25 * level * (level - 1)`; `levelFor(xp: number): { level: number; floor: number; next: number }` (floor = `xpForLevel(level)`, next = `xpForLevel(level + 1)`).
  - `tierXp: Record<Tier, number>` = `{ bronze: 20, silver: 50, gold: 100, platinum: 300 }`.
  - `platinumDue(defs: AchievementDef[], unlocked: ReadonlySet<string>): boolean`: true when the plugin has at least one non-hidden achievement and every non-hidden one is in `unlocked`.
  - `inWindow(day: DayKey, today: DayKey, pastDays?: number): boolean`: true when `pastDays` is undefined or `day >= shiftDay(today, -(pastDays - 1))`.
  - Banners:
    ```ts
    export type Celebration =
      | { kind: "unlock"; achievementId: string; title: string; tier: Tier; icon: string }
      | { kind: "level"; level: number };
    export type Banner =
      | { kind: "unlock"; text: string; icon: string; achievementId: string }   // "Bronze · First page"
      | { kind: "many"; text: string; count: number }                         // "3 trophies unlocked"
      | { kind: "level"; text: string; level: number };                       // "Level 3"
    export function toBanners(waiting: Celebration[]): Banner[];
    ```
    `toBanners`: unlocks in arrival order, one banner each if there are 1–2, a single `many` banner (icon 🏆) if 3 or more; then one `level` banner for the highest level waiting.

- [ ] **Step 1: Write the failing tests.**
  - `levelFor(0)` → level 1, floor 0, next 50; `levelFor(49)` → 1; `levelFor(50)` → 2; `levelFor(150)` → 3; `levelFor(2250)` → 10; `levelFor(9500)` → 20.
  - `platinumDue`: hidden ones not needed; a plugin with only hidden achievements → false; one visible missing → false.
  - `inWindow("2026-11-25", "2026-12-01", 7)` → true; `"2026-11-24"` → false; undefined window → true.
  - `toBanners`: 2 unlocks → 2 `unlock` banners with text `"Bronze · First page"`; 3 unlocks + levels 3 and 4 → `[{ kind: "many", text: "3 trophies unlocked", count: 3 }, { kind: "level", text: "Level 4", level: 4 }]`.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/gamification` (expected: FAIL).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Run: `npx jest src/plugins/gamification && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(gamification): level curve, platinum rule, XP window and banner collapsing"`

---

### Task 4: Gamification data and service

**Files:**
- Create: `src/plugins/gamification/gamification-service.ts` (+test), `use-gamification.ts`
- Modify: `src/plugins/gamification/index.ts` (+ `index.test.ts`)

**Interfaces:**
- Consumes: Task 2 `ctx.plugins`, `RewardSource`, `XpRule`; Task 3 helpers.
- Produces:
  - Migration `gamification:001`:
    ```sql
    CREATE TABLE gamification_awards (key TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('xp', 'unlock')),
      plugin_id TEXT NOT NULL, rule_id TEXT NOT NULL, xp INTEGER NOT NULL, day TEXT NOT NULL,
      title TEXT, tier TEXT, icon TEXT, created_at INTEGER NOT NULL);
    CREATE INDEX gamification_awards_rule_day ON gamification_awards (rule_id, day);
    CREATE TABLE gamification_progress (plugin_id TEXT NOT NULL, measure TEXT NOT NULL, best REAL NOT NULL,
      updated_at INTEGER NOT NULL, PRIMARY KEY (plugin_id, measure));
    ```
  - Events (augment `AppEvents` in `index.ts`): `gamification.unlocked { achievementId, pluginId, tier, day }`, `gamification.levelUp { level }`.
  - `createGamificationService(ctx, deps?: { now?: () => number; today?: () => DayKey }): GamificationService`, `getGamificationService(ctx)` (one per ctx), `gamificationSettled(): Promise<void>`:
    ```ts
    interface Unlock { achievementId: string; pluginId: string; title: string; tier: Tier; icon: string; day: DayKey; createdAt: number }
    interface TrophyRow { id: string; title: string; description: string; icon: string; tier: Tier;
      hidden: boolean; unlocked: Unlock | null; progress: { best: number; target: number } | null }
    interface TrophyGroup { pluginId: string; pluginName: string; enabled: boolean;
      trophies: TrophyRow[];   // platinum first, then declaration order; locked hidden ones left out
      earned: number; total: number; hiddenLocked: number }
    interface GamificationService {
      award(rule: XpRule, pluginId: string, payload: unknown): Promise<void>; // queued
      check(pluginIds?: string[]): Promise<void>;                          // queued; default: every enabled source
      summary(): Promise<{ xp: number; level: number; floor: number; next: number }>;
      unlocks(): Promise<Unlock[]>;                                        // newest first
      trophyCase(): Promise<TrophyGroup[]>;
      takeCelebrations(): Celebration[];                                  // D7 buffer, emptied by the call
      subscribe(listener: () => void): () => void;                        // after any award or new celebration
    }
    ```
  - Rules of `award`: skip if `!inWindow(day, today, rule.pastDays)`; skip if `dailyCap` reached for `(rule.id, day)`; `INSERT OR IGNORE` with key `xp:<rule.id>:<rule.key(p)>` (D4); if the level rose, push a `level` celebration and emit `gamification.levelUp` after the insert; then `check([pluginId])`.
  - Rules of `check`: for each enabled source (each in its own try/catch; a throw is logged with `console.warn` and that plugin is skipped): `measure()`, raise `gamification_progress.best` (never lower), unlock each not-yet-unlocked achievement whose `best >= target` (row: kind `unlock`, key `unlock:<id>`, `xp = tierXp[tier]`, title/tier/icon snapshot, `day = today`), then platinum (`<pluginId>.platinum`, title/description/icon from `rewards.platinum` or `"<pluginName> platinum"` / `"Every trophy in <pluginName>."` / `"🏆"`) when `platinumDue`. One transaction per plugin; after it commits: push celebrations, emit `gamification.unlocked` per unlock and `gamification.levelUp` if the level rose (one event with the new level), notify.
  - `index.ts` `activate`: for every source (enabled or not), `ctx.bus.on(rule.event, p => svc.award(rule, pluginId, p))` per rule and `ctx.bus.on(ev, () => svc.check([pluginId]))` per `recheckOn` event; `svc.check()` now, on `AppState` "active", and on `ctx.plugins.subscribe`. Cleanup removes the AppState and directory listeners.
  - `useGamification(): GamificationService`, `useGamificationVersion(): number` (bumps on `subscribe`).

- [ ] **Step 1: Write the failing tests** in `gamification-service.test.ts` with a host built from `ALL_PLUGINS`-shaped fakes: a fake plugin `f` with `rewards` (rules on a `test.done { id, day }` event, `pastDays: 7`, `dailyCap: 3` on one rule; achievements `f.one` bronze target 1 on `count`, `f.ten` silver target 10, `f.secret` hidden; a mutable `measure`), today `2026-12-01`:
  - Review Focus 1: the same `test.done` twice → one award row, `summary().xp` unchanged after the second.
  - Review Focus 2: day `2026-11-25` → 10 XP; `2026-11-24` → 0 XP; a rule without `pastDays` and a day 30 back → awarded.
  - `dailyCap: 3` → the 4th distinct key on one day earns nothing; a 4th on another day earns.
  - `measure` count 1 → `f.one` unlocks with 20 XP and a `gamification.unlocked` event after commit; count drops to 0 → still unlocked and `trophyCase` progress for `f.ten` shows best 1 (never falls).
  - `f.one` + `f.ten` unlocked, `f.secret` not → `f.platinum` unlocks (300 XP).
  - Level-up: XP crossing 50 → one `gamification.levelUp { level: 2 }` and a `{ kind: "level", level: 2 }` celebration.
  - Review Focus 3: Gamification turned off; `test.done` emitted → no row; `measure` qualifies for `f.ten`; turned on → `f.ten` unlocks with its XP; `takeCelebrations()` returns the unlocks; a second call returns `[]`.
  - Review Focus 5: a second fake plugin `g` whose `measure` throws → `f` still unlocks; `g` gets nothing; a warning is logged.
  - A source turned off → `check()` doesn't measure it; `trophyCase()` keeps its earned rows, leaves out its locked ones.
  - An unlock row whose achievement no longer exists still appears in `trophyCase()` under its stored title.
  - `index.test.ts`: the migration runs; with real `ALL_PLUGINS`, a Habits tick reaches the award log after `gamificationSettled()`.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/gamification` (expected: FAIL).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(gamification): award log, XP rules, history-checked achievements, platinum and levels"`

---

### Task 5: Journal and Habits rewards

**Files:**
- Create: `src/plugins/journal/rewards.ts` (+test), `src/plugins/habits/rewards.ts` (+test)
- Modify: `src/plugins/journal/journal-service.ts` (+test: `entryUpdated`), `src/plugins/journal/index.ts`, `src/plugins/habits/index.ts`

**Interfaces:**
- Consumes: Task 2 `RewardsContribution`, `xpRule`.
- Produces:
  - Journal event `journal.entryUpdated { entryId: string; day: DayKey }`, emitted after `update` commits (D6).
  - `journalRewards: RewardsContribution`:
    - XP: `journal.entry` on `journal.entryCreated`, 10, key `entryId`, day `day`, `dailyCap: 3`, `pastDays: 7`.
    - `recheckOn: ["journal.entryUpdated"]`.
    - measure → `{ entries, daysWithEntry, entriesWithPhoto, bestWeekDays, nightEntries }`; `bestWeekDays` = most distinct entry days in any Monday–Sunday week (`weekStart`); `nightEntries` = entries whose `created_at` local hour is 0–3.
    - Achievements (§8 table): `journal.first-page` ✍️ First page bronze `entries` 1 · `journal.ten-pages` 📚 Ten pages bronze `entries` 10 · `journal.picture-this` 📷 Picture this bronze `entriesWithPhoto` 1 · `journal.week-of-pages` 🗓️ A week of pages silver `bestWeekDays` 7 · `journal.fifty-days` 🌱 Fifty days silver `daysWithEntry` 50 · `journal.hundred-days` 🏛️ A hundred days gold `daysWithEntry` 100 · `journal.night-owl` 🦉 Night owl bronze hidden `nightEntries` 1. Platinum: 📖 Bookbinder.
  - `habitsRewards: RewardsContribution`:
    - XP: `habits.done` on `habit.completed`, 10, key `${habitId}:${day}`, day `day`, `pastDays: 7`; `habits.week` on `habit.weeklyGoalReached`, 20, key `${habitId}:${weekStart}`, day `shiftDay(weekStart, 6)`, `pastDays: 7`.
    - `recheckOn: ["habit.created"]`.
    - measure → `{ habits, ticks, daysWithTick, lateTicks }` (all habits incl. archived; `lateTicks` = checks whose `dayKey(new Date(created_at)) > day`).
    - Achievements: `habits.something-to-grow` 🌱 Something to grow bronze `habits` 1 · `habits.first-tick` ✅ First tick bronze `ticks` 1 · `habits.late` ⏪ Better late than never bronze hidden `lateTicks` 1 · `habits.fifty-ticks` 🔁 Fifty ticks silver `ticks` 50 · `habits.thirty-days` 📅 Thirty days silver `daysWithTick` 30 · `habits.two-fifty` 🏔️ Two hundred fifty ticks gold `ticks` 250. Platinum: 🌳 Gardener.
  - Descriptions: one calm line each (e.g. "Write your first entry.", "Tick a habit for an earlier day.").

- [ ] **Step 1: Write the failing tests.**
  - `journal/rewards.test.ts` (test services + host): entries on Mon–Sun of one week → `bestWeekDays` 7; 5 days of one week and 3 of the next → 5; an entry created at 02:30 local → `nightEntries` 1, at 04:00 → 0; a photo added on edit → `entriesWithPhoto` 1 and `journal.entryUpdated` emitted once after commit.
  - `habits/rewards.test.ts`: a tick for today and one for an earlier day (injected `now`) → `ticks` 2, `lateTicks` 1; ticks on 2 days → `daysWithTick` 2; an archived habit's ticks still count.
  - Both: `validateRewards` passes; ids match the lists above.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/journal src/plugins/habits` (expected: FAIL).
- [ ] **Step 3: Implement** and set `rewards` on both definitions.
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(journal,habits): XP rules, measurements and achievements for Gamification"`

---

### Task 6: Recovery rewards

**Files:**
- Create: `src/plugins/recovery/rewards.ts` (+test)
- Modify: `src/plugins/recovery/index.ts`

**Interfaces:**
- Consumes: Task 1 service behaviour; Task 2 contract; `dayCount` from `wins.ts`.
- Produces `recoveryRewards: RewardsContribution` (measure takes an injectable `today` for tests: export `measureRecovery(ctx, today: DayKey)`):
  - XP: `recovery.clean` on `recovery.cleanDay`, 10, key `${behaviourId}:${day}`, day `day` (no window); `recovery.milestone` on `recovery.milestone`, 50, key `${behaviourId}:${days}` (no window).
  - `recheckOn: ["recovery.created", "recovery.slip", "recovery.slipRemoved"]`.
  - measure → `{ behaviours, daysInRecovery, keptGoing }`: `behaviours` = all rows incl. archived; `daysInRecovery` = max `dayCount(started_on, today)` over non-archived behaviours with `started_on <= today` (0 if none); `keptGoing` = number of slips `s` (non-archived behaviours) where `shiftDay(s, 1) <= yesterday` and `shiftDay(s, 1)` is not a slip.
  - Achievements: `recovery.first-step` 👣 First step bronze `behaviours` 1 · `recovery.one-week` 🌤️ One week bronze `daysInRecovery` 7 · `recovery.thirty-days` 🌿 Thirty days silver 30 · `recovery.ninety-days` 🌳 Ninety days gold 90 · `recovery.one-year` 🌅 One year gold 365 · `recovery.kept-going` 🤝 Kept going silver hidden `keptGoing` 1. Platinum: 🛤️ Long road. Copy never mentions slips in visible text except Kept going's description once unlocked ("A slip didn't stop you.").

- [ ] **Step 1: Write the failing tests** (`rewards.test.ts`, today `2026-12-01`):
  - A behaviour started `2026-10-19` → `daysInRecovery` 44 (matches the card); archived → 0; a second one started `2026-11-30` → max of the active ones.
  - Slip `2026-11-29` only → `keptGoing` 1 (11-30 is a finished day without a slip); slips `2026-11-29` and `2026-11-30` → 0 (11-29 is followed by a slip; 11-30 is followed by today, not finished); a slip on yesterday only → 0.
  - With the full host and Gamification: a backdated behaviour (start `2026-10-19`) unlocks First step and One week and Thirty days on creation, after `gamificationSettled()`; a `cleanDay` re-sent after `slipRemoved` adds no XP row.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/recovery/rewards` (expected: FAIL).
- [ ] **Step 3: Implement** and set `rewards` on the definition.
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(recovery): XP rules, measurements and achievements for Gamification"`

---

### Task 7: The Me tab, overlay slot and Gamification's Me section

**Files:**
- Create: `src/screens/me/me-screen.tsx` (+test), `src/screens/plugin-overlays.tsx`, `src/plugins/gamification/screens/me-section.tsx` (+test)
- Modify: `src/app/(tabs)/me.tsx`, `src/app/_layout.tsx` (render `<PluginOverlays />` after the `Stack` inside `RootStack`, only when `onboarded`), `src/theme/tokens.ts` (+ `tiers` in `ColorTokens`, light and dark), `src/plugins/gamification/index.ts` (`meSection: { order: 10, component: GamificationMeSection }`), `src/core/app-provider.tsx` if a hook for `meSections`/`overlays` is needed

**Interfaces:**
- Consumes: Task 2 `host.meSections()`, `host.overlays()`; Task 4 `useGamification`, `summary()`, `unlocks()`, `trophyCase()`.
- Produces:
  - `MeScreen`: a ScrollView with each enabled plugin's section (by `order`), then the Settings row. With no sections, just the Settings row (no "Coming…" placeholder).
  - `PluginOverlays`: renders each enabled plugin's `overlay` in a full-size `pointerEvents="box-none"` layer.
  - `GamificationMeSection` (§11 sketch): "Level N" heading; a progress bar (`accessibilityRole="progressbar"`, value `xp - floor` of `next - floor`) with "X / Y XP to level N+1"; "Recent trophies": up to 3 newest unlocks (icon, title, tier, `shortDate(day)`), or "Your first trophy is close." when none; a row "Trophy case · N earned ›" → `/gamification/trophies`. Refreshes on `useGamificationVersion()`.
  - Tokens: `tiers: { bronze, silver, gold, platinum }` muted (e.g. light bronze `#A87A52`, silver `#8C8C8C`, gold `#B8932E`, platinum `#7A8FA8`; dark lighter equivalents), used for the tier label/dot only.

- [ ] **Step 1: Write the failing tests.**
  - `me-screen.test.tsx`: Gamification on → "Level 1" and "Settings"; Gamification off → no "Level", "Settings" still there.
  - `me-section.test.tsx`: 60 XP → "Level 2", "10 / 100 XP to level 3"; two unlocks → newest first with dates; none → "Your first trophy is close."; pressing the trophy case row pushes `/gamification/trophies`.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/screens/me src/plugins/gamification/screens` (expected: FAIL).
- [ ] **Step 3: Implement.** Load `expo:expo-native-ui` and `expo:expo-design-system` first.
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(gamification): Me tab with level, XP and recent trophies"`

---

### Task 8: The trophy case

**Files:**
- Create: `src/plugins/gamification/screens/trophy-case-screen.tsx` (+test), `src/app/gamification/trophies.tsx`
- Modify: `src/app/_layout.tsx` (`<Stack.Screen name="gamification/trophies" options={{ title: "Trophy case" }} />`)

**Interfaces:**
- Consumes: Task 4 `trophyCase()`; Task 7 `tiers` tokens.
- Produces `TrophyCaseScreen` (§12): a SectionList per `TrophyGroup` (header "Journal · 4 of 8"); earned rows: icon, title, tier label in its tier colour, description, "Earned Nov 3"; locked rows: dimmed icon, title, description, "6 / 10" when `progress.target > 1`; a "2 hidden trophies" line when `hiddenLocked > 0`; a turned-off plugin's group shows earned rows only, with the note "Turned off in Plugins". Each row has one accessibility label ("First page, bronze, earned November 3" / "Ten pages, bronze, 6 of 10").

- [ ] **Step 1: Write the failing tests.**
  - Groups render in plugin order with "N of M"; platinum first in each.
  - Locked count trophy shows "6 / 10"; locked target-1 trophy shows no progress.
  - Hidden locked → "1 hidden trophy" / "2 hidden trophies"; never its title.
  - A removed achievement's unlock row shows its stored title.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/gamification/screens/trophy-case` (expected: FAIL).
- [ ] **Step 3: Implement**, then start Metro once on 8082 to regenerate typed routes.
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(gamification): trophy case"`

---

### Task 9: The unlock banner

**Files:**
- Create: `src/plugins/gamification/screens/unlock-banner.tsx` (+test)
- Modify: `src/plugins/gamification/index.ts` (`overlay: UnlockBanner`)

**Interfaces:**
- Consumes: Task 3 `toBanners`, Task 4 `takeCelebrations()`/`subscribe`, `useAppLock().locked`.
- Produces `UnlockBanner` (§10): when not `locked`, takes waiting celebrations, turns them into banners (`toBanners`) and shows them one at a time at the top (below the status-bar inset), each for 4000 ms; slide down from the top (fade only when `useReducedMotion()` is true); a light haptic (`expo-haptics` `selectionAsync`) per banner; `AccessibilityInfo.announceForAccessibility(text)`; tap → `/gamification/trophies` (unlock/many) or `/me` (level) and dismiss; a swipe up dismisses (gesture handler `Gesture.Pan`/`Fling`, if `react-native-gesture-handler` is installed; otherwise tap and the timer only, noted in the outcome); while `locked`, nothing renders and celebrations stay in the service buffer. `pointerEvents="box-none"` outside the banner itself.
  - Text: unlock `"<icon> <Tier> · <title>"`, many `"🏆 N trophies unlocked"`, level `"⭐ Level N"`.

- [ ] **Step 1: Write the failing tests** (fake timers, mocked `expo-haptics`, a test lock context):
  - One unlock → `"✍️ Bronze · First page"` shows, gone after 4000 ms.
  - Review Focus 3: 3 unlocks + a level-up waiting → "🏆 3 trophies unlocked", then "⭐ Level 2".
  - Review Focus 4: `locked: true` with celebrations waiting → nothing renders and `takeCelebrations` not called; `locked: false` → the banner shows.
  - Tap → `router.push("/gamification/trophies")`; announcement called with the text.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/gamification/screens/unlock-banner` (expected: FAIL).
- [ ] **Step 3: Implement.** Load `expo:expo-animation` first.
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(gamification): a quiet banner for unlocks and level-ups"`

---

### Task 10: Docs and on-device verification

**Files:**
- Create: `docs/superpowers/plans/2026-12-02-plan-05-outcome.md`
- Modify: `CLAUDE.md` (folder map: `core/rewards/`, `screens/me/`, `screens/plugin-overlays.tsx`, `plugins/gamification/*`, the gamification route, `journal.entryUpdated`; gotcha: Gamification awards are queued, use `gamificationSettled()` in tests), `docs/superpowers/plans/2026-11-12-roadmap.md` (Plan 5 ✅ line)

- [ ] **Step 1: Update the docs** listed above, terse, in their existing style.
- [ ] **Step 2: Full checks.** Run: `npm test && npx tsc --noEmit` (expected: all pass; record the counts).
- [ ] **Step 3: Device build.** No new native code: install the existing dev build if present, else `npx expo run:android`; Metro on 8082. Emulator screen-lock PIN 0000; app PIN 2468. Read screens with `uiautomator dump --compressed` (FLAG_SECURE blanks screenshots).
- [ ] **Step 4: Device checks.** Record pass/fail with evidence in the outcome doc:
  1. Existing test data at first start of the new build: the history check unlocks what the data qualifies for, shown as one "🏆 N trophies unlocked" banner after the PIN; Me shows the level.
  2. Write an entry → XP rises by 10 on Me; a 4th entry the same day adds none.
  3. Tick a habit, untick, re-tick → XP rose once.
  4. Tick a habit for 8 days ago → no XP change; "Fifty ticks" progress still moves in the trophy case.
  5. A level-up shows "⭐ Level N"; tapping it opens Me.
  6. Banner while the app locks (background 35 s with a banner queued): only the PIN pad in the dump; the banner shows after unlocking.
  7. Trophy case: groups with "N of M", tier labels, progress, hidden count; Habits off → its locked trophies gone, earned ones stay with "Turned off in Plugins".
  8. Gamification off → Me shows only Settings, no banners; tick a habit; on → no XP for that tick, newly qualified trophies unlock.
  9. Recovery: a behaviour backdated 40 days unlocks First step, One week and Thirty days at once (collapsed banner).
  10. `dumpsys notification --noredact`: no notification mentions XP, levels or trophies.
  11. `head -c 16 files/SQLite/selfjournal.db | xxd` is not "SQLite format 3".
- [ ] **Step 5: Write the outcome doc**: status, test counts, device results, decisions D1–D8, build-time rulings, deferred findings (placeholder for the controller), and "Must do at the start of Plan 6" (Life stats listens to the same events with its own at-most-once keys; Me section order 20; `gamification.unlocked` for Plan 7 stickers).
- [ ] **Step 6: Commit** `git commit -m "docs: Plan 5 outcome, contributor and folder-map updates"`
