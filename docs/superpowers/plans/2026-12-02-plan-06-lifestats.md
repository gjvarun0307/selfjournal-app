# Plan 6: Life stats Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working Life stats plugin. Five renameable stats (3 to 6) with ranks 1 to 5 grow from mapped actions (habit ticks, recovery clean days, journal entries), settle by 3% a day, never below rank 1, and show as a radar chart on the Me tab; the user maps actions to stats on a "What feeds each stat" screen, and new habits and behaviours get a suggested stat automatically.

**Architecture:**
- **A core contract** like `rewards`: `PluginDefinition.lifeStats` lists a plugin's stat actions (event, target, key, day, points) and its targets (each habit, each behaviour, "Write a journal entry") with a suggested stat. The host validates it and `ctx.plugins.lifeStatsSources()` exposes it, so Life stats never imports Habits, Recovery or Journal.
- **Life stats** keeps a gain log (`lifestats_gains`, one row per action per stat, never deleted), its stats and mappings (`lifestats:001`). Points are computed, not stored: Σ per day min(gains, 30) × 0.97^(days since). One queue records gains and emits `lifestats.changed`.
- **UI:** a Me section (radar chart via `react-native-svg` + stat rows), `/lifestats` (rename, emoji, remove, add) and `/lifestats/feeds` (mapping). Life stats also contributes three achievements and a platinum to Gamification.

**Tech Stack:** The existing stack (Expo SDK 58, Expo Router, TypeScript, Jest/jest-expo, better-sqlite3 in tests). New: `react-native-svg` (`npx expo install react-native-svg`; SDK 58 recommends 15.16.0), a native module, so the dev build is rebuilt once (Task 6).

**Spec:** `docs/superpowers/specs/2026-12-02-lifestats-design.md` (every § below refers to it). Parent: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` §4, §5, §10. The numbers (§5) are provisional until the user signs them off; keep them as named constants in one file so the checkpoint is a constants edit.

## Decisions in this plan (check these)

| # | Decision | Alternative |
|---|---|---|
| D1 | Decay keeps 97% a day (§4), computed from the gain log at read time; nothing runs per day and nothing is stored per day. | Fixed points a day with a ceiling (parent spec wording; flagged for the checkpoint). |
| D2 | Contract in `src/core/lifestats/types.ts`, validated in the host constructor like `rewards`; `PluginDirectory.lifeStatsSources()` lists every plugin with `lifeStats` and its `enabled`. | Hand Life stats the host. |
| D3 | Gain key `"<actionId>:<action.key(payload)>"`; primary key `(key, stat_id)`; insert-or-ignore. Gains are recorded for the stats mapped **at the time of the event**; remapping never moves old gains. | Recompute gains from current mappings (a remap would rewrite the past). |
| D4 | Life stats handlers only enqueue on the service's single queue and return; `lifestatsSettled()` resolves when it's empty (tests). `lifestats.changed` is emitted from inside the queue, after the gain commits. | Await in the handler (would sit on Recovery's chain). |
| D5 | Suggestions: a source may list `suggestOn` events (Habits `habit.created`, Recovery `recovery.created`); on those, at activation and on any plugin toggle, Life stats maps every unseen target of enabled sources to its hint's stat (if that stat is shown) and marks it seen (`lifestats_seen`). A seen target is never re-suggested, so a cleared mapping stays cleared. | A prompt after saving a habit. |
| D6 | Routes `/lifestats` (`src/app/lifestats/index.tsx`) and `/lifestats/feeds` (`src/app/lifestats/feeds.tsx`); Me section `order: 20`. | Routes under `/me`. |
| D7 | The radar plots rank + progress (1.0 to 5.0) per shown stat, axes clockwise from the top, in `position` order. | Raw points (unbounded, no shared scale). |

## Global Constraints

- Android first; no web; no `.web.tsx`. Local-only, SQLCipher DB. **No network calls.**
- Colours, spacing, radii, fonts only from `src/theme/tokens.ts`. No colour literals. **No red** (default Heart emoji is 💛, not ❤️).
- Numbers (§5), all in `src/plugins/lifestats/numbers.ts`: habit tick **10**, recovery clean day **10**, journal entry **5**, cap **30** per stat per day, keep **0.97** a day, rank thresholds **[0, 50, 150, 300, 500]** for ranks 1–5, window **400** days, at most **2** stats per target, **3** to **6** shown stats.
- Default stats (§6.1), in this order: `discipline` "Discipline" 🎯, `body` "Body" 💪, `mind` "Mind" 🧠, `heart` "Heart" 💛, `craft` "Craft" 🛠️.
- Only time lowers a stat: untick, slip, slip removal, entry deletion and archiving never touch `lifestats_gains`; no row is ever updated or deleted.
- Points only from events that arrive while Life stats is on (the host's event gate does this); no back-pay.
- Never announce decay: no "dropped", "lost", "down"; no red; ranks never shown below 1 or as 0. No notifications from Life stats.
- Plugins never import another plugin's internals; Life stats imports nothing from `src/plugins/{journal,habits,recovery,gamification}` (tests may use the host + `ALL_PLUGINS` harness).
- Inside `db.transaction(async tx => …)` use only `tx`; emit only after commit. A `lifestats.*` handler must never await `lifestatsSettled()` or queued Life stats work (CLAUDE.md gotcha added in Task 9).
- The React Compiler is on: UI reads service state through a hook's return value (`useLifeStatsVersion()` in effect deps), never a hook called only to re-render. `npx expo lint` must stay at 0 problems.
- Reset-on-open and close-on-lock use `useChanged` (`@/core/ui/use-changed`), never `setState` in an effect. Sheets are `<Sheet>` (in-tree); confirms are `<InlineConfirm>`; no RN `Modal`/`Alert`.
- Migration ids `lifestats:NNN`. After adding a route file, start Metro once on port **8082** (without `CI=1`) to regenerate `.expo/types/router.d.ts`, then run `tsc`.
- Load the relevant installed skills before UI work (`expo:expo-router`, `expo:expo-native-ui`, `expo:expo-design-system`) and `superpowers:test-driven-development`. Check Expo APIs against the SDK 58 docs, never from memory.
- Commit messages: plain conventional commits, **no trailers**. File names kebab-case; tests colocated. Jest runs in `Europe/London`.

## Review Focus

1. **The same action twice.** Untick then re-tick, Recovery's `cleanDay` re-sent after `slipRemoved`, two quick ticks: exactly one gain per stat. Test: Task 3.
2. **Remapping and clearing.** A gain stays with the stat it was recorded for after a remap; a target whose stats were all cleared is not re-suggested after a restart or a plugin toggle. Test: Task 3.
3. **A removed stat.** No new gains go to it, it leaves the chart and `levels()`, and restoring it shows its points decayed to today; removing the 4th-to-last (to 3) works, a 3rd removal and a 7th stat throw. Test: Task 3.
4. **A long absence.** Opening 60 days after the last gain shows exactly `points × 0.97^60`; a burst of 30 past clean days (a catch-up) counts each at its own day, and the cap applies per day. Test: Task 2 (formula, cap), Task 4 (burst through the host).
5. **Life stats off, then on.** Ticks while off record nothing; on again, levels are the old gains decayed to today; Me shows no Life stats section while off. Test: Task 3 (gains), Task 6 (section via `meSections`).

---

## File Structure

```
src/
  core/
    lifestats/types.ts               # StatHint, StatAction, statAction(), StatTarget, LifeStatsContribution, LifeStatsSource
    lifestats/validate.ts (+test)    # id/points checks
    plugins/types.ts                 # PluginDefinition.lifeStats; PluginDirectory.lifeStatsSources
    plugins/host.ts (+test)          # validation + directory
  plugins/
    habits/lifestats.ts (+test)      # habits.tick action, targets, habitStatHint()
    recovery/lifestats.ts (+test)    # recovery.cleanDay action, targets
    journal/lifestats.ts (+test)     # journal.entry action, one target
    {habits,recovery,journal}/index.ts  # lifeStats: …
    lifestats/
      index.ts (+test)               # definition, lifestats:001, activate, meSection, rewards
      numbers.ts                     # every §5 constant
      points.ts (+test)              # statPoints, rankOf
      radar.ts (+test)               # radarVertices geometry
      lifestats-service.ts (+test)   # stats, mappings, gains, suggestions, levels, queue
      use-lifestats.ts               # useLifeStats, useLifeStatsVersion
      rewards.ts (+test)             # achievements + measure
      screens/ radar-chart.tsx  me-section.tsx  stats-screen.tsx  feeds-screen.tsx  (+tests)
  app/lifestats/index.tsx  app/lifestats/feeds.tsx
```

---

### Task 1: The Life stats contract

**Files:**
- Create: `src/core/lifestats/types.ts`, `src/core/lifestats/validate.ts` (+test)
- Modify: `src/core/plugins/types.ts`, `src/core/plugins/host.ts` (+ `host.test.ts`), `CONTRIBUTING.md` (new "Contributing Life stats actions" section)

**Interfaces:**
- Produces (`src/core/lifestats/types.ts`):
  ```ts
  export type StatHint = "discipline" | "body" | "mind" | "heart" | "craft";
  export interface StatAction<K extends keyof AppEvents = keyof AppEvents> {
    id: string;                        // "<pluginId>.<name>", e.g. "habits.tick"
    event: K;
    points: number;                    // positive integer
    target(p: AppEvents[K]): string;   // which target the action is about, e.g. habitId
    key(p: AppEvents[K]): string;      // unique per action, e.g. `${habitId}:${day}`
    day(p: AppEvents[K]): DayKey;
  }
  export function statAction<K extends keyof AppEvents>(a: StatAction<K>): StatAction; // typed helper, returns a widened
  export interface StatTarget {
    actionId: string; id: string; label: string; emoji: string;
    hint?: StatHint; archived?: boolean;
  }
  export interface LifeStatsContribution {
    actions: StatAction[];
    targets(ctx: PluginContext): Promise<StatTarget[]>;  // reads only the plugin's own tables
    suggestOn?: (keyof AppEvents)[];                      // D5
  }
  export interface LifeStatsSource {
    pluginId: string; pluginName: string; enabled: boolean;
    lifeStats: LifeStatsContribution;
    targets(): Promise<StatTarget[]>;                      // bound to the plugin's own context
  }
  ```
- `validateLifeStats(pluginId, c: LifeStatsContribution): void` throws on: action id not prefixed `<pluginId>.`, duplicate action ids, `points` not a positive integer.
- `PluginDefinition.lifeStats?: LifeStatsContribution`; `PluginDirectory.lifeStatsSources(): LifeStatsSource[]` (every plugin with `lifeStats`, plugin order, `enabled` live). The host constructor runs `validateLifeStats`.

- [ ] **Step 1: Write the failing tests.** `validate.test.ts`: each throw case; a valid contribution passes. `host.test.ts`: `lifeStatsSources()` lists only plugins with `lifeStats`, `enabled` follows `setEnabled`, `targets()` receives that plugin's context (`ctx.pluginId === "a"`); an invalid `lifeStats` throws in the constructor.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/core/lifestats src/core/plugins/host` (expected: FAIL).
- [ ] **Step 3: Implement** the types, validator and directory method. In `CONTRIBUTING.md` document the fields, the gain key (D3), that `targets` reads only your own tables, hints, `suggestOn`, and "never take points away".
- [ ] **Step 4: Run all tests, the typecheck and lint.** Run: `npm test && npx tsc --noEmit && npx expo lint` (expected: pass, 0 problems).
- [ ] **Step 5: Commit** `git commit -m "feat(core): Life stats contract and directory"`

---

### Task 2: Points, ranks and radar geometry (pure)

**Files:**
- Create: `src/plugins/lifestats/numbers.ts`, `points.ts` (+test), `radar.ts` (+test)

**Interfaces:**
- Produces:
  - `numbers.ts`: `POINTS = { habitTick: 10, cleanDay: 10, journalEntry: 5 }`, `DAILY_CAP = 30`, `KEEP = 0.97`, `RANK_THRESHOLDS = [0, 50, 150, 300, 500] as const`, `WINDOW_DAYS = 400`, `MAX_STATS_PER_TARGET = 2`, `MIN_STATS = 3`, `MAX_STATS = 6`.
  - `statPoints(gains: { day: DayKey; points: number }[], today: DayKey): number`: per day sum, capped at `DAILY_CAP`, × `KEEP ** daysBetween(day, today)`; days after today count as today (never > 1 weight); days older than `WINDOW_DAYS` ignored.
  - `rankOf(points: number): { rank: 1 | 2 | 3 | 4 | 5; progress: number }`: progress in [0, 1) toward the next threshold; rank 5 → progress 1.
  - `radarVertices(values: number[], radius: number, center: { x: number; y: number }, max = 5): { x: number; y: number }[]`: one point per value, first straight up, clockwise, distance `radius × value / max`.

- [ ] **Step 1: Write the failing tests.**
  - `statPoints`: 10 points on each of the last 6 days (today included) → `55.6` (±0.1), rank 2; 5 days → `47.1`, rank 1; 4 gains of 10 on one day → counts 30; a single 100-point gain 60 days ago → `100 × 0.97^60` (≈ 16.1); a gain 401 days ago → 0; empty → 0.
  - `rankOf`: 0 → `{1, 0}`; 49.9 → rank 1; 50 → `{2, 0}`; 100 → `{2, 0.5}`; 499 → rank 4; 500 → `{5, 1}`; 10000 → `{5, 1}`.
  - The §5 scenarios as one table test (simulate day by day with `statPoints`): one daily habit first reaches rank 2 on day 6 and rank 3 on day 20; two daily actions on one stat reach rank 5 on day 46.
  - `radarVertices([5, 5, 5], 100, {x: 100, y: 100})` → first `{100, 0}`; for 4 values the second is to the right (`x > 100`, `y ≈ 100`); value 0 → the center.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/lifestats/points src/plugins/lifestats/radar` (expected: FAIL).
- [ ] **Step 3: Implement** the three files (`daysBetween` from `@/core/days/days`).
- [ ] **Step 4: Run them to see them pass.** Run: same (expected: PASS).
- [ ] **Step 5: Commit** `git commit -m "feat(lifestats): points with decay, ranks and radar geometry"`

---

### Task 3: Life stats data, service and plugin

**Files:**
- Create: `src/plugins/lifestats/lifestats-service.ts` (+test), `use-lifestats.ts`
- Modify: `src/plugins/lifestats/index.ts` (+ `index.test.ts`)

**Interfaces:**
- Consumes: Task 1 contract, Task 2 functions.
- Produces:
  - Migration `lifestats:001`:
    ```sql
    CREATE TABLE lifestats_stats (id TEXT PRIMARY KEY, name TEXT NOT NULL, emoji TEXT NOT NULL,
      position INTEGER NOT NULL, removed_at INTEGER, created_at INTEGER NOT NULL);
    CREATE TABLE lifestats_mappings (action_id TEXT NOT NULL, target_id TEXT NOT NULL, stat_id TEXT NOT NULL,
      PRIMARY KEY (action_id, target_id, stat_id));
    CREATE TABLE lifestats_seen (action_id TEXT NOT NULL, target_id TEXT NOT NULL, PRIMARY KEY (action_id, target_id));
    CREATE TABLE lifestats_gains (key TEXT NOT NULL, stat_id TEXT NOT NULL, day TEXT NOT NULL, points INTEGER NOT NULL,
      created_at INTEGER NOT NULL, PRIMARY KEY (key, stat_id));
    CREATE INDEX lifestats_gains_stat_day ON lifestats_gains (stat_id, day);
    ```
    plus `INSERT`s of the five default stats (positions 0–4).
  - `lifestats.changed { statIds: string[]; day: DayKey }` (declared in `index.ts`), emitted from inside the queue after a gain commits, only if at least one row was inserted.
  - `interface Stat { id: string; name: string; emoji: string; position: number; removed: boolean }`
  - `interface StatLevel extends Stat { points: number; rank: 1|2|3|4|5; progress: number }`
  - `LifeStatsService` (`createLifeStatsService(ctx, deps?: { now?; today? })`, `getLifeStatsService(ctx)` one per context):
    - `stats(): Promise<Stat[]>` (all, by position) · `levels(today?: DayKey): Promise<StatLevel[]>` (shown only)
    - `rename(id, name, emoji)`: name trimmed, 1–20 chars, else throws
    - `add(name, emoji): Promise<string>` (id `stat-<uuid>`, last position) · `remove(id)` · `restore(id)`: throw `StatCountError` if the result would have fewer than `MIN_STATS` or more than `MAX_STATS` shown
    - `mappings(): Promise<{ actionId: string; targetId: string; statIds: string[] }[]>` · `setMapping(actionId, targetId, statIds)`: replaces the set; throws above `MAX_STATS_PER_TARGET`; also marks the target seen
    - `record(source: LifeStatsSource, action: StatAction, payload): void` (enqueues; mapped stats that are shown, one gain row each, key per D3)
    - `syncSuggestions(): void` (enqueues; D5)
    - `subscribe(listener): () => void` (after any write) · `lifestatsSettled(): Promise<void>` (module export)
  - `activate(ctx)`: for each source in `ctx.plugins.lifeStatsSources()`, `ctx.bus.on(action.event, p => svc.record(source, action, p))` for every action and `ctx.bus.on(ev, () => svc.syncSuggestions())` for every `suggestOn`; `syncSuggestions()` once and on `ctx.plugins.subscribe`. `meSection` is added in Task 6, `rewards` in Task 5.
  - `use-lifestats.ts`: `useLifeStats(): LifeStatsService`, `useLifeStatsVersion(): number` (like `useGamificationVersion`).

- [ ] **Step 1: Write the failing tests** (`lifestats-service.test.ts` with a fake source and `test.*` events declared in the test; `today` injected as `2026-12-02`):
  - Fresh DB → `stats()` is the five defaults in order; `levels()` all rank 1, points 0.
  - A target mapped to `body` + `mind`: one event → two rows, both `levels` > 0; the **same payload again → no new rows** and no second `lifestats.changed`.
  - Remap to `heart` after a gain: the earlier gain stays on `body`; the next event goes to `heart`.
  - Unmapped target → no rows, no event.
  - `remove("craft")`: the next event mapped to `craft` adds nothing; `levels()` has 4; `restore("craft")` → its earlier points decayed to today. Removing down to 3 works; a 4th removal throws `StatCountError`; `add` × 3 to reach 6 works, a 7th throws.
  - `rename` to "" or 21 chars throws; to "Spirit" keeps the id.
  - `syncSuggestions` with targets `{hint: "body"}`, `{hint: "craft"}` (craft removed), `{}`: first maps to `body`, the others to nothing; all three seen. After `setMapping(…, [])` and another `syncSuggestions`, still unmapped.
  - `setMapping` with 3 stats throws.
- [ ] **Step 2: Write the failing plugin test** (`index.test.ts`, host + fake plugin with `lifeStats`): an event while Life stats is on records a gain; after `setEnabled("lifestats", false)`, an event records nothing; on again, `levels()` shows the first gain only.
- [ ] **Step 3: Run them to see them fail.** Run: `npx jest src/plugins/lifestats` (expected: FAIL).
- [ ] **Step 4: Implement** the migration, service, hooks and `activate`. Use `ctx.db.transaction(tx => …)` for multi-row writes; emit after commit (D4).
- [ ] **Step 5: Run all tests, typecheck, lint.** Run: `npm test && npx tsc --noEmit && npx expo lint` (expected: pass).
- [ ] **Step 6: Commit** `git commit -m "feat(lifestats): stats, mappings, gain log, suggestions and the plugin"`

---

### Task 4: Habits, Recovery and Journal actions

**Files:**
- Create: `src/plugins/habits/lifestats.ts` (+test), `src/plugins/recovery/lifestats.ts` (+test), `src/plugins/journal/lifestats.ts` (+test)
- Modify: `src/plugins/habits/index.ts`, `src/plugins/recovery/index.ts`, `src/plugins/journal/index.ts` (`lifeStats: …`), `src/plugins/index.test.ts`

**Interfaces:**
- Consumes: Task 1 contract; Task 3 service (integration tests only, through the host).
- Produces:
  - Habits: action `habits.tick` on `habit.completed`, points `10`, target `habitId`, key `${habitId}:${day}`, day `p.day`; targets = non-deleted habits (`archived` from `archived_at`), hint `habitStatHint(name, emoji)`; `suggestOn: ["habit.created"]`.
  - `habitStatHint(name: string, emoji: string): StatHint`: emoji 💧🚶🏃🧘🍎🏋️🚴 or words walk, run, stretch, water, gym, yoga, sleep → `body`; 📖🧠 or read, learn, study → `mind`; 🎵🎨✍️ or practise/practice, instrument, draw, paint, write, code → `craft`; call, friend, family, thank → `heart`; else `discipline`. Words match case-insensitively as whole words.
  - Recovery: `recovery.cleanDay` on `recovery.cleanDay`, points `10`, target `behaviourId`, key `${behaviourId}:${day}`; targets = behaviours, hint `discipline`; `suggestOn: ["recovery.created"]`.
  - Journal: `journal.entry` on `journal.entryCreated`, points `5`, target `"entry"`, key `entryId`; one target `{ id: "entry", label: "Write a journal entry", emoji: "📓", hint: "heart" }`.
  - The point values come from each plugin's own literal (Habits, Recovery and Journal must not import `@/plugins/lifestats/numbers`); the Life stats index test asserts they equal `POINTS`.

- [ ] **Step 1: Write the failing tests.**
  - `habitStatHint`: "Drink a glass of water" 💧 → body; "Read a few pages" 📖 → mind; "Practise an instrument" 🎵 → craft; "Call a friend" 📞 → heart; "Brush teeth at night" 🪥 → discipline; "Thread" 🧵 → discipline (no partial-word match on "read").
  - Each plugin's `targets(ctx)` on a test DB returns its rows with the hint.
  - Through the host with `ALL_PLUGINS` (in `src/plugins/index.test.ts`): create a habit → after `lifestatsSettled()` it is mapped to its hint; tick it → a gain of 10 on that stat; untick → still there; re-tick → still one row. A Recovery behaviour, then `recovery.cleanDay` emitted for each of the 30 days before today (what a catch-up after a long absence sends; Recovery only emits days since the behaviour was added, so the test emits them on the bus) → 30 gains on `discipline`, each on its own day, and `levels()` equals `statPoints` over those days. A journal entry → 5 on `heart`.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/habits/lifestats src/plugins/recovery/lifestats src/plugins/journal/lifestats src/plugins/index` (expected: FAIL).
- [ ] **Step 3: Implement** the three contributions and wire them into the definitions.
- [ ] **Step 4: Run all tests, typecheck, lint.** Run: `npm test && npx tsc --noEmit && npx expo lint` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(habits,recovery,journal): Life stats actions and targets"`

---

### Task 5: Life stats trophies

**Files:**
- Create: `src/plugins/lifestats/rewards.ts` (+test)
- Modify: `src/plugins/lifestats/index.ts` (`rewards: lifestatsRewards`)

**Interfaces:**
- Consumes: Task 3 `levels()` (via `createLifeStatsService(ctx)`), Plan 5's `RewardsContribution`.
- Produces: `lifestatsRewards` with no XP rules, `recheckOn: ["lifestats.changed"]`, `measure` → `{ bestRank: max rank of shown stats, minRank: min rank of shown stats }`, achievements:
  - `lifestats.rank-up` "Rank up" "Reach rank 2 in any stat." 🌱 bronze, `bestRank` ≥ 2
  - `lifestats.well-rounded` "Well rounded" "Have every stat at rank 2 or more at once." 🧭 silver, `minRank` ≥ 2
  - `lifestats.rank-five` "Rank five" "Reach rank 5 in any stat." ⭐ gold, `bestRank` ≥ 5
  - platinum "All-rounder" "Collect every Life stats trophy." 🌈

- [ ] **Step 1: Write the failing tests.** `measure` on a fresh DB → `{ bestRank: 1, minRank: 1 }`; with gains putting `body` at rank 3 → `bestRank: 3, minRank: 1`. Through the host with `ALL_PLUGINS`: gains taking a stat to rank 2, then `lifestats.changed` → after `gamificationSettled()`, `unlock:lifestats.rank-up` exists and `lifestats.well-rounded` does not.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/lifestats/rewards` (expected: FAIL).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests, typecheck, lint.** (expected: pass)
- [ ] **Step 5: Commit** `git commit -m "feat(lifestats): trophies for ranks"`

---

### Task 6: Radar chart and the Me section

**Files:**
- Create: `src/plugins/lifestats/screens/radar-chart.tsx` (+test), `src/plugins/lifestats/screens/me-section.tsx` (+test)
- Modify: `package.json` (`npx expo install react-native-svg`), `src/plugins/lifestats/index.ts` (`meSection: { order: 20, component: LifeStatsMeSection }`)

**Interfaces:**
- Consumes: `radarVertices`, `useLifeStats`, `useLifeStatsVersion`, `useToday`.
- Produces:
  - `<RadarChart stats={{ label: string; emoji: string; value: number }[]} size={number} />`: `Svg` with 5 ring polygons (`colors.border`), axis lines, the value polygon (`colors.accent` stroke, `fillOpacity` 0.2), emoji labels outside each vertex; `accessible`, `accessibilityLabel` = "Life stats: Discipline rank 2, Body rank 3, …".
  - `LifeStatsMeSection`: header "Life stats", caption "Grows with what you do, and settles when you rest.", the chart (values `rank + progress`), then a row per shown stat: emoji, name, "Rank N", a thin progress bar (`accent` on `surfaceAlt`); the whole section is a button to `/lifestats` ("Life stats, open"). Reloads on `useLifeStatsVersion()` and `today`.
- [ ] **Step 1: Install** `npx expo install react-native-svg`; confirm the version is SDK 58's recommended one; `npx expo prebuild --clean` is **not** run here (Task 9 rebuilds).
- [ ] **Step 2: Write the failing tests.** Chart: the accessibility label lists every stat and rank; renders 3 to 6 axes without throwing. Me section: with `body` at rank 3 it shows "Body" and "Rank 3"; a removed stat is absent; pressing navigates to `/lifestats`. `host.meSections(["gamification", "lifestats"])` orders Gamification first; without `lifestats` in the ids, no Life stats section.
- [ ] **Step 3: Run them to see them fail.** Run: `npx jest src/plugins/lifestats/screens` (expected: FAIL).
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run all tests, typecheck, lint.** (expected: pass)
- [ ] **Step 6: Commit** `git commit -m "feat(lifestats): radar chart and Me section"`

---

### Task 7: The stats screen

**Files:**
- Create: `src/plugins/lifestats/screens/stats-screen.tsx` (+test), `src/app/lifestats/index.tsx`
- Modify: `src/app/_layout.tsx` if stack screens are declared there (title "Life stats")

**Interfaces:**
- Consumes: Task 3 service (`levels`, `stats`, `rename`, `add`, `remove`, `restore`), `<EmojiSheet>`, `<Sheet>`, `<InlineConfirm>`, `<KeyboardForm>` if a name field needs the keyboard.
- Produces: `/lifestats`:
  - A row per shown stat (emoji, name, "Rank N"); tapping opens an edit sheet: name field, emoji (opens `<EmojiSheet>`), Save; "Remove" (shown only while more than 3) with `<InlineConfirm>` "Remove Craft? Its points are kept if you bring it back." / "Remove" / "Keep it".
  - "Add a stat" (shown only while fewer than 6): a sheet listing removed stats ("Bring back") and "New stat" (name + emoji).
  - A row "What feeds each stat" → `/lifestats/feeds`.
  - Footnote: "Stats settle a little each day, so they show the last few weeks. They never go below rank 1."
- [ ] **Step 1: Write the failing tests.** Rename Body → "Strength" shows "Strength"; an empty name keeps Save disabled; with 3 shown, no "Remove"; with 6 shown, no "Add a stat"; remove → confirm → gone, then "Add a stat" lists it under "Bring back"; the sheets close when the app locks (`useChanged(locked)`).
- [ ] **Step 2: Run them to see them fail.** (expected: FAIL)
- [ ] **Step 3: Implement**; start Metro once on 8082 to regenerate typed routes.
- [ ] **Step 4: Run all tests, typecheck, lint.** (expected: pass)
- [ ] **Step 5: Commit** `git commit -m "feat(lifestats): stats screen (rename, emoji, remove, add)"`

---

### Task 8: What feeds each stat

**Files:**
- Create: `src/plugins/lifestats/screens/feeds-screen.tsx` (+test), `src/app/lifestats/feeds.tsx`

**Interfaces:**
- Consumes: `ctx.plugins.lifeStatsSources()` (enabled only) and their `targets()`, service `mappings`, `setMapping`, `stats`.
- Produces: `/lifestats/feeds` ("What feeds each stat"): a group per enabled source (its `pluginName`), a row per non-archived target (emoji, label, chips of its shown stats or "Nothing yet" in `textMuted`); tapping opens a sheet "<label> feeds…" with a toggle per shown stat; at 2 selected the others are disabled with the note "Up to two". Changes save on toggle. Intro line: "Each tick, clean day or entry adds points to the stats it feeds."
- [ ] **Step 1: Write the failing tests.** Groups and rows from two fake sources; a turned-off source and an archived target are absent; toggling Mind on a target saves `setMapping(…, ["body","mind"])`; with two on, the third toggle is disabled; a removed stat's chip doesn't show.
- [ ] **Step 2: Run them to see them fail.** (expected: FAIL)
- [ ] **Step 3: Implement**; start Metro once on 8082 for typed routes.
- [ ] **Step 4: Run all tests, typecheck, lint.** (expected: pass)
- [ ] **Step 5: Commit** `git commit -m "feat(lifestats): what feeds each stat"`

---

### Task 9: Docs, rebuild and on-device checks

**Files:**
- Modify: `CLAUDE.md` (folder map: `src/core/lifestats/`, `src/plugins/lifestats/`; gotcha: `lifestats.*` handlers never await `lifestatsSettled()`), `docs/superpowers/plans/2026-11-12-roadmap.md` (Plan 6 ✅)
- Create: `docs/superpowers/plans/2026-12-02-plan-06-outcome.md`

- [ ] **Step 1: Rebuild the dev build** (`react-native-svg` is native): `npx expo prebuild --clean && npx expo run:android --port 8082` on emulator-5554; confirm `android:allowBackup="false"` survives prebuild.
- [ ] **Step 2: On-device checks** (Metro on 8082 without `CI=1`; `uiautomator dump --compressed` while a PIN is set):
  1. Me shows Life stats under Gamification: a pentagon, five stats at rank 1.
  2. A new habit "Go for a walk" → Feeds shows it on Body; tick it → Body's bar moves.
  3. Remap it to Mind; tick another day → Mind moves, Body keeps its points.
  4. Rename Heart → "Kindness" with a new emoji: the chart label and the row follow.
  5. Remove Craft → a square; Add a stat → bring back Craft → a pentagon again; add a 6th → a hexagon.
  6. Life stats off → no section on Me, ticks add nothing; on → the section returns.
  7. Lock with the edit sheet open → only the PIN pad; after unlocking the sheet is closed.
  8. DB still encrypted (`head -c 16 … | xxd` not "SQLite format 3").
- [ ] **Step 3: Write the outcome doc**: results table, deviations, deferred findings, and a **numbers checkpoint** section restating §5 with the simulated feel, for the user to sign off.
- [ ] **Step 4: Run all tests, typecheck, lint.** (expected: pass)
- [ ] **Step 5: Commit** `git commit -m "docs: Plan 6 outcome, CLAUDE.md and roadmap"`
