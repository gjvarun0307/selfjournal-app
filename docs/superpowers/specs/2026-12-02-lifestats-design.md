# Life stats plugin: design (Plan 6)

*Date: 2026-12-02 · Status: the user asked Claude to go ahead with its own numbers (2026-12-02). The numbers in §5 are provisional until the user signs them off at the checkpoint (parent spec §10); changing them is a constants edit, not a redesign.*
*Parent spec: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` §10 (Life stats), §4 (plugins), §5 (the Me tab). Builds on Plan 5 (`docs/superpowers/plans/2026-12-02-plan-05-outcome.md`): the rewards contract, `ctx.plugins`, `meSection`.*

Everything below comes from the parent spec unless marked **[Claude's call]**. The user opted out of the design questions for this plugin, so every choice the spec leaves open is Claude's call.

---

## 1. Intent

Life stats is a mirror of recent life, inspired by Persona's social stats: a handful of qualities (by default **Discipline, Body, Mind, Heart, Craft**) that rise from the things you actually do and settle back when you stop, so the shape on the Me tab shows how the last few weeks have gone rather than an all-time best. It is separate from Gamification: XP only goes up; stats move both ways, gently, and never below rank 1.

## 2. Goals, non-goals, anti-goals

**Goals**
- 3 to 6 stats, default 5, each renameable (name and emoji). Ranks 1 to 5, everyone starts at rank 1.
- Points from **mapped actions**: each habit, each recovery behaviour's clean days, writing a journal entry. The user decides what feeds which stat; the app suggests a stat when a habit or behaviour is created.
- **Daily decay** per calendar day, caught up for days the app wasn't opened. Rank never below 1.
- A radar chart on the Me tab (triangle for 3 up to hexagon for 6), with the stats listed under it.
- Stats count only actions that happen while Life stats is on.

**Non-goals (first release)**
- Mapping per journal entry type (e.g. Gratitude → Heart) **[Claude's call]**: one "Write a journal entry" action for now; per-type mapping can come later without a data change (see §6, targets).
- Rank-up banners or notifications. Ranks show on Me only.
- Life stats history graphs.
- Deleting Life stats data (Plan 8).

**Anti-goals: failure even if it works**
- Red, alarm or guilt copy when a stat settles ("You lost…", "Body dropped!"). Decay is never announced; Me just shows the current shape.
- A slip, an untick or a deleted entry taking points away. Only time lowers a stat.
- A rank below 1, or a stat shown as 0 / empty.
- Life stats importing another plugin's code or reading its tables.
- Stat names or ranks in notifications.

## 3. Constraints

The project's global rules (CLAUDE.md): local only, tokens for every colour, plugins talk through `PluginDefinition` and the event bus, migrations `lifestats:NNN`, sheets in-tree, Android first. The radar chart needs `react-native-svg` (`npx expo install react-native-svg`, SDK 58 recommends 15.16.0), a native module, so the dev build is rebuilt once.

## 4. Approaches considered **[Claude's calls]**

**Decay**
- *Fixed points a day* (the parent spec's wording): simple, but with steady activity points grow without end, so it needs a ceiling, and from the ceiling a stat takes months to come down at a constant pace, the same pace near rank 1 as at rank 5.
- *A share of the points a day* (**chosen**): each stat keeps 97% of its points from one day to the next. Steady activity settles at a steady level (no ceiling needed), a stat falls fastest from the top and slowest near the bottom, and the "recent" window has a clear size (half-life about 23 days). This departs from "a fixed number of points" in the parent spec; it is flagged for the numbers checkpoint.

**Where points live**
- *A running total per stat*, decayed on each open: needs catch-up bookkeeping, and an action for a past day lands with the wrong age.
- *A gain log, totals computed* (**chosen**): every counted action is a row (stat, day, points). A stat's points today = Σ over days of min(that day's gains, daily cap) × 0.97^(days since). Decay catch-up is automatic and exact, a tick for last Tuesday counts as last Tuesday's, and nothing is ever deleted, so an untick can't take points away.

**How Life stats learns about habits and behaviours**
- *Reading their tables*: forbidden (plugins never touch another's internals).
- *A contribution on `PluginDefinition`* (**chosen**), like `rewards`: each plugin lists its stat actions (which event, which item it is about, points) and can list its items with a suggested stat. Life stats reads them through `ctx.plugins`.

**Suggesting a stat for a new habit**
- *A question inside the Habits form*: Habits can't know about stats.
- *A prompt from Life stats after saving*: one more interruption at a happy moment.
- *Apply the suggestion automatically* (**chosen**): when Life stats first sees a habit or behaviour (on `habit.created` / `recovery.created`, and at start for anything it hasn't seen), it maps it to the suggested stat. The user changes it any time under "What feeds each stat". A cleared mapping stays cleared.

## 5. The numbers (provisional; checkpoint with the user) **[Claude's calls]**

| What | Value |
|---|---|
| A habit ticked (any day) | 10 points to each stat it feeds |
| A clean day in recovery (per behaviour) | 10 points |
| A journal entry written | 5 points |
| Cap per stat per day | 30 points (more actions that day add nothing more to that stat) |
| Decay | keeps 97% a day (≈ 3% lost a day, half-life ≈ 23 days) |
| Rank thresholds | rank 2 at 50 points, rank 3 at 150, rank 4 at 300, rank 5 at 500 |
| Stats per action | 0 to 2 (each gets the full points) |

What that feels like (simulated):
- One daily habit: rank 2 after ~6 days, rank 3 after ~20, settles just above rank 4 after ~2½ months.
- A walk 4 times a week: rank 2 after ~9 days, settles at rank 3.
- Two daily actions on one stat: rank 3 after ~9 days, rank 4 after ~20, rank 5 after ~6½ weeks.
- Stopping everything from rank 5: rank 4 after ~10–17 days, rank 3 after ~4–5 weeks, back to rank 1 after ~3 months.

## 6. Design

### 6.1 Stats
- Table `lifestats_stats (id, name, emoji, position, removed_at)`. Seeded with the five defaults (ids `discipline`, `body`, `mind`, `heart`, `craft`; emoji 🎯 💪 🧠 💛 🛠️) **[Claude's call: 💛 not ❤️, to keep red out]**.
- Rename: name 1–20 characters, emoji via the shared `<EmojiSheet>`.
- Remove (only while more than 3 are shown): hidden, not deleted; its points and mappings are kept. **Add a stat** (only while fewer than 6): bring back a removed one, or a new one with a name and emoji (id `stat-<uuid>`).
- Order: by `position`; new ones go last. No reordering UI in this plan.

### 6.2 Actions and targets (the contribution)
In `src/core/lifestats/types.ts`:
- `StatHint = "discipline" | "body" | "mind" | "heart" | "craft"`: a suggestion by default id. Renaming a stat keeps its id, so a suggestion still lands on it; a hint for a removed stat is dropped.
- `StatAction<K>`: `{ id: "<pluginId>.<name>", event: K, label, points, target(p): string, key(p): string, day(p): DayKey }`. Example: Habits' `habits.tick` on `habit.completed`, target = habitId, key = `habitId:day`.
- `LifeStatsContribution`: `{ actions: StatAction[]; targets(ctx): Promise<StatTarget[]> }`, `StatTarget = { actionId, id, label, emoji, hint?: StatHint, archived?: boolean }`.
- `PluginDefinition.lifeStats?: LifeStatsContribution`; the host validates ids and points like `rewards`, and `ctx.plugins.lifeStatsSources()` lists them with `enabled`.
- Contributions in this plan:
  - **Habits**: `habits.tick` (10, target per habit; hint from the habit's emoji/name: 💧🚶🏃🧘🍎🏋️🚴 / walk, run, stretch, water, gym, yoga, sleep → body; 📖🧠 / read, learn, study → mind; 🎵🎨✍️ / practise, instrument, draw, write, code → craft; call, friend, family, thank → heart; otherwise discipline).
  - **Recovery**: `recovery.cleanDay` (10, target per behaviour, hint discipline).
  - **Journal**: `journal.entry` (5, one target `entry` "Write a journal entry", hint heart).

### 6.3 Mapping
- Table `lifestats_mappings (action_id, target_id, stat_id)`, primary key on all three; `lifestats_seen (action_id, target_id)` records that the suggestion was applied once.
- "What feeds each stat" screen: actions grouped by plugin (only plugins that are on; archived habits and behaviours hidden), each row shows the item and chips of its stats; tapping opens a sheet with the shown stats as toggles (at most 2).

### 6.4 Gains, decay, ranks
- Table `lifestats_gains (key, stat_id, day, points, created_at)`, primary key `(key, stat_id)` with `key = "<actionId>:<action key>"`: at most once per action per stat. Insert-or-ignore.
- On an action's event (while on): look up its mapped, shown stats; insert one row per stat for the event's day. Untick, slip, entry deleted: nothing happens.
- `points(stat, today) = Σ_day min(Σ gains that day, 30) × 0.97^(today − day)` over the last 400 days (older rows weigh about 0.0005%). Pure function in `src/plugins/lifestats/points.ts`, unit-tested with the §5 scenarios.
- `rank(points)`: highest rank whose threshold ≤ points; never below 1. Progress within a rank = share of the way to the next threshold (rank 5: full).
- Event `lifestats.changed { statIds, day }` after a gain commits (for the Me section and Gamification).

### 6.5 Me section and screens
- **Me section** (order 20, under Gamification's): title "Life stats", the radar chart, then one row per stat (emoji, name, "Rank 3", a thin progress bar to the next rank). Tapping opens `/lifestats`. Caption: "Grows with what you do, and settles when you rest." **[Claude's call]**
- **Radar chart** (`react-native-svg`): one axis per shown stat, 5 rings (ranks 1–5), the shape at rank + progress (e.g. 2.4) so small changes show. Colours from tokens (accent at low opacity for the fill, accent line, `border` rings). `accessible` with a label listing each stat and rank; the list below repeats it.
- **`/lifestats`**: the stats (rename, emoji, remove), "Add a stat", and a row into **`/lifestats/feeds`** ("What feeds each stat").
- Turning Life stats off hides its Me section (via `meSection`) and stops counting; turning it on again shows the same stats, decayed to today. No back-pay.

### 6.6 Gamification (Life stats contributes `rewards`)
- `lifestats.rank-up` bronze "Rank up": any stat reaches rank 2.
- `lifestats.well-rounded` silver "Well rounded": every shown stat at rank 2 or more at once.
- `lifestats.rank-five` gold "Rank five": any stat reaches rank 5.
- Platinum "All-rounder".
- Measures from current ranks; Gamification keeps the best, so decay never takes a trophy back. `recheckOn: ["lifestats.changed"]`.
- `quiet: true`: these trophies unlock without a banner (§2: no rank-up banners); they show in the trophy case. (User ruling 2026-12-02.)

## 7. Left to the builder
Component structure, the exact chart geometry and label placement, copy beyond what's quoted above, test layout, and the order of tasks.
