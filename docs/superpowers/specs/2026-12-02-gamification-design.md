# Gamification plugin: design (Plan 5)

*Date: 2026-12-02 · Status: approved by the user 2026-12-02 (approach, banner style, platinum and past-day XP decided by the user)*
*Parent spec: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` §9 (Gamification), §4 (plugins), §5 (navigation, the Me tab). Builds on Plan 4: `docs/superpowers/plans/2026-12-01-plan-04-outcome.md` ("Must do at the start of Plan 5") and Plan 3's M-7 (`docs/superpowers/plans/2026-11-13-plan-03-outcome.md`).*

Everything below was said or confirmed by the user, in the parent spec or in this brainstorm, unless marked **[Claude's call]**.

---

## 1. Intent

Gamification makes coming back feel rewarding, in the style of Steam and PlayStation trophies: the things people already do in SelfJournal (writing a page, ticking a habit, another day in recovery) earn **XP**, XP adds up to a **level**, and milestones unlock **achievements** (trophies) in bronze, silver, gold and platinum.

It exists because the app is meant to be *fun to come back to* (spec §1), for people who often struggle to stick with things. So it must be **kind**: it only ever goes up, nothing is taken away for any reason, and it never shouts.

## 2. Goals, non-goals, anti-goals

**Goals (Plan 5)**
- XP from real actions, declared by the plugin that owns the action (Habits, Recovery, Journal), awarded **at most once** per action.
- A level from total XP, with an early level-up on the first day.
- Achievements contributed by each plugin, with tiers, some hidden, and a platinum per plugin.
- Achievements checked **against stored history**, so new or missed ones unlock as soon as someone qualifies.
- A permanent award log, so "only goes up" holds even when source data is edited or deleted.
- A quiet unlock banner for every unlock and level-up (the user chose option **A**: a small banner, PlayStation style).
- The **Me** tab (currently a placeholder) with level, XP and a way into the trophy case; and the **trophy case** screen.

**Non-goals (later plans)**
- Placing achievement stickers on the canvas: the canvas and sticker tray arrive in Plan 7. Plan 5 records what's needed (each achievement's icon and the day it unlocked) so Plan 7 can offer them.
- Life stats (Plan 6) and its radar chart on Me. Plan 5 leaves room for it on the Me tab.
- Achievements that need two plugins at once (e.g. "log a Habit win", which needs Journal) **[Claude's call]**: they would make a plugin's platinum unreachable when the other plugin is off.
- Deleting Gamification's data (Plan 8's "delete this plugin's data" action).

**Anti-goals: failure even if it works**
- XP, levels or achievements ever going down, including after a slip, an untick, or a deleted entry.
- Streak multipliers, "don't break the chain", or progress that visibly falls back to zero.
- Loud, blocking or repeated celebrations; red; guilt copy.
- XP for the same action twice (an untick and re-tick, a slip removed and re-added).
- Gamification importing another plugin's code or reading its tables.
- Notifications about XP or trophies (they would name behaviours; spec §11.4 keeps notifications generic).

## 3. Constraints (from the project)

- Plugins connect only through events and declared contributions (CLAUDE.md, spec §4.2). Gamification never imports Habits, Recovery or Journal.
- XP is awarded only for events that happen while Gamification is on: no back-pay (spec §9).
- Never emit or await events inside `db.transaction` (CLAUDE.md gotcha).
- Colours, spacing, radii and fonts from `src/theme/tokens.ts`; in-tree overlays (no RN `Modal`/`Alert`); the app lock covers everything.
- Turning a plugin off keeps its data; turning Gamification off keeps the ledger.

## 4. Approach

**Chosen by the user: each plugin answers "how far along am I?" from its own data.**

Considered:
1. **Plugins measure their own progress (chosen).** Each plugin declares XP rules and achievements in its `PluginDefinition`, plus a function that measures its own numbers (e.g. "entries written", "days in recovery") from its own tables. Gamification re-runs the measurements and unlocks whatever qualifies. Meets the spec's history rule; progress bars come for free. Cost: each plugin writes a few count queries.
2. **Gamification counts events itself.** Simpler for plugin authors, but it only knows what happened while it was listening, so a trophy added in an update starts at zero for everyone and nothing earned while it was off is ever recognised. Breaks spec §9's history rule. Rejected.
3. Gamification reading other plugins' tables (breaks plugin isolation) or hard-coding every rule inside Gamification (contributors couldn't add achievements with their plugins). Ruled out.

## 5. Must do first (Plan 4 handoff)

Before Gamification listens to `recovery.cleanDay`, fix Recovery's clean-day catch-up edges (Plan 4 deferred M5):
- The marker means "processed through yesterday", not "last emitted day".
- `setArchived(true)` runs `catchUp()` first, so days owed before archiving aren't dropped.
- `logSlip`/`removeSlip` go through the same per-context catch-up chain, so they can't race a running catch-up.
- Never emit `cleanDay` for a day inside an archived window (including after a slip is removed there).

**Start-up order [Claude's call]:** today each plugin's `activate` runs in turn, and Recovery's catch-up starts during its own activation. On a first launch the host awaits DB writes between activations, so Recovery could emit catch-up events before Gamification has subscribed, and that XP would be lost. The host must finish activating every enabled plugin before any plugin's start-up work emits events (for example, a host "all activated" step that start-up work waits for). The builder picks the mechanism; a test must prove Gamification receives clean days caught up at boot.

## 6. What a plugin contributes

`PluginDefinition` gains an optional `rewards` section **[Claude's call on the shape; the builder may refine names]**:

- **XP rules.** Each rule names an event, the XP it's worth, an **award key** built from the payload, and the day it belongs to. Example: Habits' `habit.completed` → 10 XP, key `habits.done:<habitId>:<day>`. Rules may carry a per-day cap (used by Journal, §7) and a past-day window (§7).
- **Achievements.** Each has an id (`<pluginId>.<name>`), title, one-line description, tier (bronze, silver or gold), hidden or not, an icon (an emoji) **[Claude's call: emoji, matching the rest of the app]**, and a **target**: "unlocked when measurement `<name>` reaches N".
- **A measure function** that returns the plugin's numbers in one call (`{ entries: 12, daysWithEntry: 9, bestWeekDays: 5, … }`), reading only the plugin's own tables. It runs with the plugin's own context.
- **Platinum** is not declared as a rule: Gamification adds one per plugin that contributes achievements, unlocked when all that plugin's **non-hidden** achievements are (the user's decision: hidden trophies are surprise extras, so nobody has to slip, stay up late or forget to earn a platinum). The plugin may give its platinum a title, description and icon (defaults: "<Plugin name> platinum").

The host gathers `rewards` from enabled plugins, the same way it gathers entry types today, and gives Gamification a read-only way to get them. `CONTRIBUTING.md` documents the section.

## 7. XP

**Rules (provisional values) [Claude's call; spec §12 leaves the numbers to the builder]:**

| Action | XP | Award key (at most once) |
|---|---|---|
| Journal entry created | 10, for at most 3 entries per entry day | `journal.entry:<entryId>` |
| Habit done | 10 | `habits.done:<habitId>:<day>` |
| Weekly goal reached | 20 | `habits.week:<habitId>:<weekStart>` |
| Recovery clean day | 10 | `recovery.clean:<behaviourId>:<day>` |
| Recovery milestone | 50 | `recovery.milestone:<behaviourId>:<days>` |
| Achievement unlocked | bronze 20 · silver 50 · gold 100 · platinum 300 | `achievement:<achievementId>` |

- **Back-dated actions earn XP only within the last 7 days** (the user's decision): a habit tick or journal entry for today or any of the 6 days before earns XP as usual; one for an older day earns none, but still counts toward trophies (they use all history). A weekly goal counts if its week ends within that window. Recovery clean days and milestones have no window: they are automatic and caught up for days the app wasn't opened, not back-dated by the person.
- An older back-dated action that earned no XP stays without XP; there's no key written for it, so nothing changes if the window rule is tuned later **[Claude's call]**.
- Unticks, slips, removed slips and deleted entries never take XP away. A re-sent event with a key already in the log does nothing (this covers Plan 3 M-7 and Recovery's re-sent clean days).
- Plain XP gains show no banner; they show on the Me tab **[Claude's call; only unlocks and level-ups get a banner]**.

**Level curve [Claude's call]:** total XP needed to reach level *L* is `25 × L × (L − 1)`: level 2 at 50, 3 at 150, 4 at 300, 5 at 500, 10 at 2,250, 20 at 9,500. No cap. Everyone starts at level 1. A first day of one entry, one habit made and ticked, and their first trophies comes to about 80 XP: level 2 on day one. Someone doing three habits, an entry and one recovery day earns about 50 a day: level 10 in around six weeks, level 20 in around six months.

## 8. Achievements

**Provisional list [Claude's call; the builder may adjust wording; the user reviews it with this doc].** "Days" means different calendar days. Hidden ones show as "Hidden trophy" until unlocked.

**Journal**
| Trophy | Tier | Unlocks when |
|---|---|---|
| ✍️ First page | Bronze | 1 entry written |
| 📚 Ten pages | Bronze | 10 entries |
| 📷 Picture this | Bronze | an entry has a photo |
| 🗓️ A week of pages | Silver | an entry on all 7 days of one calendar week (Mon–Sun) |
| 🌱 Fifty days | Silver | entries on 50 days |
| 🏛️ A hundred days | Gold | entries on 100 days |
| 🦉 Night owl *(hidden)* | Bronze | an entry written between midnight and 4 am |
| 📖 Bookbinder | Platinum | all the non-hidden trophies above |

**Habits**
| Trophy | Tier | Unlocks when |
|---|---|---|
| 🌱 Something to grow | Bronze | a habit created |
| ✅ First tick | Bronze | 1 habit tick |
| ⏪ Better late than never *(hidden)* | Bronze | a tick added for an earlier day |
| 🔁 Fifty ticks | Silver | 50 ticks |
| 📅 Thirty days | Silver | ticks on 30 days |
| 🏔️ Two hundred fifty ticks | Gold | 250 ticks |
| 🌳 Gardener | Platinum | all the non-hidden trophies above |

**Recovery**
| Trophy | Tier | Unlocks when |
|---|---|---|
| 👣 First step | Bronze | something added to recover from |
| 🌤️ One week | Bronze | 7 days in recovery |
| 🌿 Thirty days | Silver | 30 days in recovery |
| 🌳 Ninety days | Gold | 90 days in recovery |
| 🌅 One year | Gold | 365 days in recovery |
| 🤝 Kept going *(hidden)* | Silver | a clean day after a logged slip |
| 🛤️ Long road | Platinum | all the non-hidden trophies above |

- **"Days in recovery"** is the same number the Recovery card shows ("In recovery since Oct 19 · 44 days"): the highest day count among behaviours that aren't archived, counted from the start date the person entered, slips included (they never move the date) **[Claude's call: a trophy that disagreed with the card would feel wrong]**. So a behaviour entered with an earlier start date can unlock these straight away.
- **Progress never visibly falls [Claude's call, after the builder check].** Live numbers can drop (a habit or entries deleted, a behaviour archived, a start date moved later), so Gamification keeps a **best-so-far** value per measurement in its own table (`gamification_progress`: plugin, measurement name, best value, updated time), raised on every check and never lowered. Progress bars show the best-so-far value and achievements unlock from it. Earned trophies stay regardless.
- No "in a row" achievements: "A week of pages" is one calendar week, not a streak.

**When achievements are checked [Claude's call]:** after any event an XP rule listens to (for that plugin), after any other event the plugin lists as a re-check trigger (e.g. `habit.created`, `recovery.created`, a photo added on edit), at app start, when the app returns to the foreground, when Gamification is turned on, and when any plugin is turned on. Only enabled plugins are measured. A newly shipped achievement unlocks on the next check for anyone who already qualifies.

**Turned-off plugins [Claude's call]:** the trophy case still shows a turned-off plugin's earned trophies; its locked ones are hidden until it's on again.

## 9. The award log (migration `gamification:001`) [Claude's call; the builder may refine]

- `gamification_progress`: best-so-far per measurement (§8).
- `gamification_awards`: one row per award, never updated or deleted: award key (primary key), kind (`xp` or `unlock`), the plugin it came from, the rule or achievement id, XP granted, the day it belongs to, created time. `INSERT OR IGNORE` on the key gives "at most once".
- Unlocks keep the day they happened (Plan 7 offers the sticker for that day's page).
- Total XP is the sum of the log; the level is computed from it.
- Award handling runs one at a time (a single queue), so per-day caps, unlock checks and level-up detection never interleave.
- Trophies unlocked from history (at start-up, on re-enable, after an update) earn their trophy XP like any other unlock: the unlock itself happens while Gamification is on **[Claude's call]**.
- An achievement whose definition later disappears (renamed or removed in an update) stays in the log and stays in the trophy case under its stored title **[Claude's call]**; the log stores the title, tier and icon at unlock time.

## 10. The unlock banner (option A)

- **What:** a small banner slides in at the top of the screen for about 4 seconds: icon, tier and title ("🏆 Bronze · First page"), or "⭐ Level 3". Tapping it opens the trophy case (or the Me tab for a level-up). Swipe or wait to dismiss. Never blocks anything underneath.
- **One at a time:** banners queue. If more than two arrive together (a catch-up at start-up, re-enabling, a new app version), they collapse into one: "🏆 3 trophies unlocked" **[Claude's call]**.
- **Under the lock:** the banner sits under the app-lock overlay; while locked, banners wait in the queue and show after unlocking **[Claude's call]**.
- **Alongside Habits' tick moment:** the banner is at the top, the tick sheet at the bottom, so both can show.
- **Accessibility:** TalkBack announces the banner text; with Reduce motion on, it fades instead of sliding **[Claude's call]**.
- Calm copy: no exclamation marks in a row, no "Amazing!!!", no confetti storm. A gentle haptic tick is fine **[Claude's call]**.
- The overlay is contributed by Gamification and rendered by the root layout when Gamification is on **[Claude's call on mechanism: an optional overlay contribution in `PluginDefinition`]**.

## 11. The Me tab

The Me tab moves from a placeholder to real content. Plugins contribute sections to it **[Claude's call: an optional "Me section" contribution, rendered in order for enabled plugins; Life stats adds its chart in Plan 6]**. Settings stays as the last row.

```
 Me
 ┌───────────────────────────────┐
 │  Level 4                       │
 │  ████████░░░░  120 / 200 XP    │
 │  to level 5                    │
 ├───────────────────────────────┤
 │  Recent trophies               │
 │  ✍️ First page · Bronze  Nov 3 │
 │  ✅ First tick · Bronze  Nov 3 │
 │  Trophy case  ·  9 of 21    ›  │
 └───────────────────────────────┘
   (Life stats chart, Plan 6)
   ⚙ Settings                   ›
```

With Gamification off, Me shows only the other sections and Settings.

## 12. The trophy case

A screen reached from Me (route e.g. `/trophies`; the builder picks the path under the folder-map rules).

- Grouped by plugin (Journal, Habits, Recovery), each with "4 of 8" and its platinum at the top.
- Earned trophies: icon, title, tier, description, the date earned.
- Locked, non-hidden: dimmed icon, title, description, and progress where it's a count ("6 / 10"); no progress for yes/no ones.
- Hidden locked ones: a single "2 hidden trophies" line per plugin, revealed when unlocked.
- Tier colours come from new tokens (bronze, silver, gold, platinum) in `tokens.ts`, muted, not loud **[Claude's call]**.
- Read-only; nothing to configure.

## 13. Events Gamification emits (after commit)

- `gamification.unlocked { achievementId, pluginId, tier, day }`: for Plan 7's stickers and Plan 6 if useful.
- `gamification.levelUp { level }`.

## 14. Later (tracked so nothing is lost)

- Achievement stickers on the canvas (Plan 7).
- Achievements that span two plugins.
- An option to turn banners off, if the user wants one later.
- A per-achievement detail sheet (currently the row shows everything).

## 15. How we'll know it works

- Unit tests: the 7-day past-day window (day 6 back earns, day 7 back doesn't, clean days always do), platinum ignores hidden trophies, best-so-far progress never falls, at-most-once keys (untick/re-tick, slip removed/re-added, duplicate events), per-day cap, level curve, platinum, history check after re-enable, measurements per plugin, no award while Gamification is off, boot catch-up reaches Gamification, Recovery's M5 edge fixes.
- Device checks (emulator): first-day flow reaches level 2 with banners; three unlocks at once collapse into one banner; banner waits under the app lock; turning Habits off hides its locked trophies; turning Gamification off and on unlocks what was earned meanwhile with no XP for actions while it was off; no notification ever mentions XP or trophies.

## 16. Left to the builder

- Exact names of the `rewards` types and functions; the overlay and Me-section contribution shapes; the start-up ordering mechanism (§5).
- Banner styling and motion within the tokens; trophy case layout details.
- Final copy for titles and descriptions (calm, kind, no exclamation-mark runs).
- Query shapes for each plugin's measurements.
