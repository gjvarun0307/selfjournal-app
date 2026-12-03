# Plan 6 (Life stats): outcome and handoff

*Completed 2026-12-02 on branch `plan-06-lifestats` (not merged, not pushed). The final whole-branch review ran (Opus): no Critical; its fix wave (`90bf437`, `8658305`) was re-reviewed clean.*

**Status:** all 9 tasks done (commits `7883b14..eb8bc6e`, Task 9's `5c4ddd5`, the K1 fix `5a98ea9` the `docs:` updates and the final-review fix wave `90bf437..8658305`). 826 tests pass (99 suites), `tsc` is clean and `npx expo lint` reports 0 problems. Task 9's on-device checks on the Android emulator (`Medium_Phone`, emulator-5554, dev build rebuilt for `react-native-svg`, Metro on 8082): all 8 brief checks pass. The Task 7 keyboard check that jest couldn't cover failed at first (a sheet's bottom ~210 px stayed under the soft keyboard, K1). Task 9's fix round 1 fixed it in `src/core/ui/sheet.tsx`, and it **passes** on re-check (see "Sheet and the soft keyboard").

**Numbers signed off by the user 2026-12-02** ("looks good, we can change later based on usage"). Most numbers are one constant in `src/plugins/lifestats/numbers.ts`. The three point values are the exception: they are literals in each plugin's own `lifestats.ts` (plugins can't import Life stats), and `POINTS` in `numbers.ts` only mirrors them, pinned by `src/plugins/index.test.ts`. Changing a point value means editing that plugin's `lifestats.ts` and `POINTS` together.

## What was built beyond the plan

- `src/core/ui/sheet.tsx` (Task 7 fix rounds, Task 9 fix round 1): the panel is padded by how far the keyboard reaches into the sheet, measured in window coordinates (`keyboardOverlap`), and its content scrolls (`maxHeight` 92%), so a sheet with a text field isn't covered by the keyboard on edge-to-edge Android, under a stack header or above a tab bar. `recovery/screens/fix-slips-sheet.tsx` lost its inner ScrollView (the Sheet's own scroll handles long lists). CLAUDE.md notes "don't nest a vertical ScrollView in a Sheet".
- Ruling R1: Task 6 created `src/app/lifestats/index.tsx` and a minimal stats screen so the Me section's `router.push("/lifestats")` type-checks; Task 7 grew it.
- CONTRIBUTING gained "Contributing Life stats actions" (Task 1, with T1-m1's "a seen target is never suggested again" added in Task 3).

## On-device results

Run on 2026-12-02 on emulator-5554. `npx expo prebuild --clean` and `npx expo run:android` ran (the installed APK's md5 matches `android/app/build/outputs/apk/debug/app-debug.apk`, which contains `lib/arm64-v8a/libreact_codegen_rnsvg.so`); the merged manifest still has `android:allowBackup="false"`. Metro was restarted with `npx expo start --port 8082` (no `CI=1`). The app data was reset with `pm clear` so the checks start from the five defaults; checks 1–6 ran without a PIN (so screenshots work) and check 7 after setting PIN 2468. Screens were read with `uiautomator dump --compressed` and screenshots, and driven with `adb shell input`.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Me shows Life stats under Gamification: a pentagon, five stats at rank 1 | Pass | Me: Level card, Recent trophies, Trophy case, then "Life stats", "Grows with what you do, and settles when you rest.", the chart (`Life stats: Discipline rank 1, Body rank 1, Mind rank 1, Heart rank 1, Craft rank 1`), five rows "Rank 1", then Settings. Screenshot: a regular pentagon at the inner ring, emoji labels 🎯 💪 🧠 💛 🛠️ clockwise from the top. |
| 2 | New habit "Go for a walk" → Feeds shows it on Body; tick → Body's bar moves | Pass | Starter "Go for a walk", Every day, saved. `/lifestats/feeds`: Journal "Write a journal entry, feeds Heart"; Habits "Go for a walk, feeds Body" (suggested from the 🚶 emoji). Ticked today → Me: Body's bar at about 20% (10 / 50) and the Body vertex out past the others; the rest unchanged. |
| 3 | Remap to Mind; tick another day → Mind moves, Body keeps its points | Pass | Feeds sheet "Go for a walk feeds…": Body off, Mind on → row reads "feeds Mind". Calendar → Dec 1 → Mark done ("Marked done."). Me: Body's bar still about 20%, Mind's about 19% (10 × 0.97 for yesterday), both vertices out. |
| 4 | Rename Heart → "Kindness" with a new emoji: chart label and row follow | Pass | Edit sheet: name "Kindness", emoji 🌿 from the emoji sheet, Save. `/lifestats` row "Kindness, rank 1, edit"; Me chart label `… Kindness rank 1 …`, the axis label is 🌿 and the row "🌿 Kindness". |
| 5 | Remove Craft → square; Add a stat → bring back Craft → pentagon; add a 6th → hexagon | Pass | Remove → inline confirm "Remove Craft? Its points are kept if you bring it back." → Remove: Me shows a square (diamond) with 🎯 💪 🧠 🌿. Add a stat sheet: "Removed stats · 🛠️ Craft · Bring back" → five rows again on `/lifestats`. New stat "Play" (⭐) → Add: six rows, "Add a stat" gone (6 is the maximum), Me shows a hexagon with ⭐ after 🛠️. (Me wasn't opened between bring-back and the 6th stat; the 5-axis shape is the same code path as check 1.) |
| 6 | Life stats off → no Me section, ticks add nothing; on → section returns | Pass | Settings › Plugins › Life stats off: Me shows only the Gamification card and Settings. A Journal entry ("while-off", which feeds Kindness) saved while off. On again (same run, no restart): the section is back with the same six stats; Kindness's bar empty (no back-pay). A second entry while on → Kindness's bar at about 10% (5 / 50). |
| 7 | Lock with the edit sheet open → only the PIN pad; after unlocking the sheet is closed | Pass | PIN 2468 set. `/lifestats` → Body's edit sheet open ("Edit stat", "Body", Remove) → Home at 20:36:30 → relaunch at 20:37:13 (past the 30 s grace). Compressed dump: only "Welcome back", the PIN digits, Unlock, Forgot PIN? (and the dev-client Tools button). A full dump had no "Edit stat". After the PIN: `/lifestats` with the rows and no sheet. |
| 8 | DB still encrypted | Pass | `adb exec-out run-as app.selfjournal head -c 16 files/SQLite/selfjournal.db \| xxd` → `649c 9943 574f 9eb6 2389 2175 954a 4dd5`, not "SQLite format 3". |

### Sheet and the soft keyboard (Task 7 device check)

**Pass after Task 9's fix round 1** (`5a98ea9`). The emulator has a hardware keyboard, so Gboard first shows only its floating toolbar (no inset, not a real test); restarting Gboard (`am force-stop com.google.android.inputmethod.latin`) gives the docked keyboard: `mGivenContentInsets` top 1454, touchable region from y **1517** (the keyboard's top edge).

**Before the fix (failed):**
- Edit stat sheet (name focused): field and Save above the keyboard, **Remove** under it. `sheet-scroll` `[0,842][1080,1727]`, Remove `[63,1476][1017,1602]`.
- Add a stat sheet (new stat name focused): **Add** cut off at the keyboard's edge; `sheet-scroll` again ended at 1727. The panel didn't scroll (its box was too tall, not too short).
- Root cause: RN's `KeyboardAvoidingView` pads by `frame.y + frame.height − keyboard.screenY`, but `frame` comes from `onLayout` (relative to its parent, so `y` is 0 here) while `screenY` is a window coordinate. The sheet starts under the stack header at window y 210, so the padding came out 210 short (2190 − 1517 = 673 instead of 2400 − 1517 = 883). On a tab screen the sheet starts at y 231 and ends above the tab bar at 2208, so a fixed `keyboardVerticalOffset` would be wrong for one or the other.

**The fix:** the Sheet measures its own root in the window (`measureInWindow` on layout) and pads the panel by `keyboardOverlap(frame, keyboardTop) = max(0, frame.top + frame.height − keyboardTop)`, with the keyboard's top from `keyboardDidShow`/`keyboardDidHide` (and `Keyboard.metrics()`, read once when the sheet mounts while the keyboard is already up; the listeners track it from then on). `KeyboardForm` keeps its `KeyboardAvoidingView` with the header height as `keyboardVerticalOffset`, which is right for a form screen's root but not for a sheet that may sit anywhere. Unit tests pin `keyboardOverlap` for the stack and tab geometry seen on the device.

**Re-check (keyboard top 1517 in every case):**

| # | Case | Result | Evidence (uiautomator bounds) |
|---|---|---|---|
| a | `/lifestats` edit-stat sheet, name focused | Pass | `sheet-scroll` `[0,632][1080,1517]`; Save `[63,1108][1017,1234]`; Remove `[63,1266][1017,1392]`. |
| b | `/lifestats` add-stat sheet, new stat name focused | Pass | `sheet-scroll` `[0,522][1080,1517]`; Bring back Body `[727,663][1017,789]`; Add `[63,1265][1017,1391]`. |
| c | A tab-screen sheet with a text field | None exists | No Habits or Recovery tab sheet takes text (pause, tick, day, starting, slip, fix-slips and milestone sheets have no `TextInput`; only `EmojiSheet` and the Life stats sheets do). Checked another plugin's stack-screen sheet instead: the habit form's emoji sheet (`/habits/[id]/edit`, inside `KeyboardForm`), Emoji field focused: `sheet-scroll` `[0,419][1080,1517]`, Use this `[63,1266][1017,1392]`. No double padding from the form's own avoider. |
| d | Keyboard closed: panel at the bottom as before | Pass | Edit stat sheet: `sheet-scroll` `[0,1515][1080,2400]`, Remove `[63,2149][1017,2275]` (same as before the fix). Habits tab tick sheet: avoider `[0,231][1080,2208]`, `sheet-scroll` `[0,1590][1080,2208]` (ends at the tab bar), Not now `[63,2020][524,2146]` (same as in check 2). Emoji sheet on the habit form: `sheet-scroll` `[0,1302][1080,2400]`. |

Also re-checked: the emoji sheet opened from the edit-stat sheet **while the keyboard is up** now sits above it (`sheet-scroll` `[0,368][1080,1517]`), because the sheet starts from `Keyboard.metrics()`. Its "Use this" first showed clipped at 1517 (`[63,1430][1017,1517]`), and a drag on the panel scrolled it to `[63,1367][1017,1493]` with the keyboard still open. Keys typed then still go to the name field behind it (K2, still deferred).

Other things seen on device:
- Metro logs a third require cycle at boot, the same shape as Gamification's (M9 in Plan 5): `app-provider → plugins/index → lifestats/index → screens/me-section → use-lifestats → app-provider`. Harmless while the imports are used only inside render or hooks.
- With six stats a 0.2-rank difference (10 points) is hard to see in the hexagon; the rows' bars show it clearly.
- The emoji shortcuts on the Life stats page included ❤️ (red); fixed in the final review wave (now 💛). The default was already 💛.
- The emulator data now holds: PIN 2468, habit "Go for a walk" (Mind), five shown stats (Discipline, Mind, Kindness 🌿, Craft, Play ⭐; Body removed during the re-check), two Journal entries today.

## Decisions made in the plan

| # | Decision |
|---|---|
| D1 | Decay keeps 97% a day, computed from the gain log at read time; nothing runs or is stored per day. (The parent spec said "fixed points a day with a ceiling": part of the checkpoint below.) |
| D2 | Contract in `src/core/lifestats/types.ts`, validated in the host like `rewards`; `ctx.plugins.lifeStatsSources()` lists every plugin with `lifeStats` and its `enabled`. |
| D3 | Gain key `"<actionId>:<action.key(payload)>"`, primary key `(key, stat_id)`, insert-or-ignore. Gains go to the stats mapped at the time of the event; a remap never moves old gains. |
| D4 | Life stats handlers only enqueue and return; `lifestatsSettled()` for tests; `lifestats.changed` is emitted from inside the queue after the gain commits. |
| D5 | Suggestions via `suggestOn` (Habits `habit.created`, Recovery `recovery.created`), at activation and on any plugin toggle; a seen target (`lifestats_seen`) is never re-suggested. |
| D6 | Routes `/lifestats` and `/lifestats/feeds`; Me section `order: 20`. |
| D7 | The radar plots rank + progress (1.0–5.0) per shown stat, clockwise from the top in `position` order. |

## Decisions made during the build (check these)

| # | Decision | Why | If wrong |
|---|---|---|---|
| R1 | Task 6 creates `src/app/lifestats/index.tsx` and a minimal read-only stats screen; Task 7 extends it. | `typedRoutes`: the Me section's push to `/lifestats` fails `tsc` until the route exists (spec §6.5 needs it anyway). | Task 7 rewrites a small screen. |
| R2 | The "What feeds each stat" row on `/lifestats` came in Task 8 with its route, not Task 7. | Same `typedRoutes` reason. | None. |
| R3 | The "points equal `POINTS`" assertion lives in `src/plugins/index.test.ts` (the `ALL_PLUGINS` harness), not `lifestats/index.test.ts`. | Keeps "Life stats imports nothing from other plugins". | None. |
| R4 | The Task 2 example "100-point gain 60 days ago → 16.1" was replaced by 30 × 0.97^60 ≈ 4.8 plus a test that 100 in a day counts 30. | Spec §6.4 caps per day before decay; the plan's example ignored the cap. | One test value. |
| R5 | `setMapping` replaces a target's whole set, removed-stat mappings included; the feeds screen passes only shown stats, so editing a target drops its removed-stat mappings. Untouched targets keep them for a restore. | Spec §6.1 keeps a removed stat's mappings, §6.3 caps at 2. | A restored stat loses a mapping on targets edited while it was removed. |
| R6 | Task 5's host integration test (a Gamification unlock) lives in `src/plugins/index.test.ts`, not `lifestats/rewards.test.ts`. | Keeps "Life stats imports nothing from gamification" without another M8-style exception. | None. |

## Deferred findings

From the task reviews (minor, not fixed):
- T1-m2 (`statAction` casts via `unknown`; mandated by the plan), m3 (the validator doesn't check `suggestOn`/targets).
- T2-m1 (no test pins day 400 as inclusive), m2 (gains dated in the future aren't merged into today before the cap; they count at full value, = T3-m4; nothing dates gains ahead today), m3 (`radarVertices` doesn't clamp above the max), m4 (`rankOf` `it.each` title `%d`).
- T3-m1 (no test that a turned-off source's targets aren't marked seen and are suggested once it's on, or that a toggle triggers a sync), m2 (no test that user edits notify listeners), m3 (a write notifies inside its queued task, so a throwing listener rejects an edit that did commit), m4 (= T2-m2), m6 (R5 handling, done in Task 8).
- T4-m1 (an invisible U+FE0F literal in `habits/lifestats.ts:133`; write it as an escape), m2 (skin-toned or compound emoji fall through to the word match), m3 (`archived_at = 1` in a test), m4 (Journal test passes `{}` as `ctx`). Also "Jest did not exit" once on `src/plugins/index` run alone; not reproduced with `--detectOpenHandles`, probably older.
- T5-m1 (no `measure` test excluding a removed stat or taking the min across several stats), m2 (the host test doesn't assert rank-five absent).
- T6-m1 (**a11y**: the Me card's Pressable label "Life stats, open" probably hides the chart's and rows' rank labels from TalkBack; for the final review), m2 (4-axis side labels about 1.6 px past the box), m3 (the axis-count test only checks it doesn't throw), m4 (fewer than 3 stats draws a degenerate chart; the section renders nothing until the first load), m5 (a test hard-codes the 5 defaults).
- T7: no tests for the failure path, the busy guard, the 20-character cap or nested Back; the add sheet isn't opened in the lock test; a redundant `run(async …)` wrapper; `sheet.tsx` has unrelated reformatted lines; T7-m1 the handle-to-content gap is now sm + md (was md). The keyboard padding is the device check above.
- T8-m1 (an intent for a stat removed while its save is pending never clears), m2 (a failed save with two queued saves flickers or keeps the first change), m3 (the toggle doesn't enforce the cap itself; the disabled Switch does), m4 (a shadowed `live`); no tests for the in-flight ignore or a failed save; the empty state shows only the intro line; `shownIds` is O(n²) in the chip loop.

From Task 9's device run:
- **K1 (Important): fixed** in Task 9 fix round 1 (`5a98ea9`): Sheet keyboard padding was short by the sheet's window top (about 210 px under a stack header). Details above.
- **K2 (Minor):** the emoji button in a sheet with a focused field leaves the keyboard up. Since the K1 fix the emoji sheet sits above the keyboard, but keys typed still go to the field behind it. Dismissing the keyboard before opening the emoji sheet would avoid it.
- **K3 (Minor):** a third boot require cycle through `lifestats/index → me-section → use-lifestats → app-provider` (same as Plan 5's M9).

## Numbers checkpoint (for the user to sign off)

These are the spec's §5 numbers. The point rows live in each plugin's `lifestats.ts` (mirrored by `POINTS` in `numbers.ts`); the rest are constants in `src/plugins/lifestats/numbers.ts`:

| What | Value | Constant |
|---|---|---|
| A habit ticked (any day) | 10 points to each stat it feeds | `points: 10` in `src/plugins/habits/lifestats.ts` (+ `POINTS.habitTick`) |
| A clean day in recovery (per behaviour) | 10 points | `points: 10` in `src/plugins/recovery/lifestats.ts` (+ `POINTS.cleanDay`) |
| A journal entry written | 5 points | `points: 5` in `src/plugins/journal/lifestats.ts` (+ `POINTS.journalEntry`) |
| Most a stat can gain in one day | 30 points (more that day adds nothing to that stat) | `DAILY_CAP = 30` |
| How fast a stat settles | keeps 97% a day (about 3% a day; half-life about 23 days) | `KEEP = 0.97` |
| Ranks | rank 1 from 0, rank 2 at 50, rank 3 at 150, rank 4 at 300, rank 5 at 500 points | `RANK_THRESHOLDS = [0, 50, 150, 300, 500]` |
| How far back points count | 400 days (older ones weigh about 0.0005%) | `WINDOW_DAYS = 400` |
| Stats one action can feed | 0 to 2, each gets the full points | `MAX_STATS_PER_TARGET = 2` |
| Stats shown | 3 to 6 (5 to start) | `MIN_STATS = 3`, `MAX_STATS = 6` |

A stat never shows below rank 1, a drop is never announced, and nothing you do lowers it: only time does.

### What that feels like (simulated with the real `statPoints` and `rankOf`)

Each line is one stat fed only by what's described, counted day by day:

- **One daily habit** (10 a day): rank 2 on day 6, rank 3 on day 20, rank 4 on day 76 (about 2½ months). It then settles at about 333 points, just above rank 4, and stays there. One action alone never reaches rank 5.
  - After 30 days (rank 3, 200 points), a **2-week break**: still rank 3 after a week, rank 2 after two weeks (130), back to rank 1 after about 46 days off. Two weeks of the habit again brings it back to where it was (rank 3, 201).
  - After 90 days (just into rank 4, 312), a **2-week break**: rank 3 after a week (252) and still rank 3 after two weeks (204); rank 2 after a month; rank 1 after about 2 months off. Two weeks back on gives rank 3 at 249, a little under where it stopped.
- **A walk 4 times a week** (10 each): rank 2 on day 9, rank 3 on day 51, then settles around 180–190 points, mid rank 3.
- **The same habit 2 days in 3**: rank 3 on day 35, about 205 at day 90, settling around 220 (mid rank 3).
- **A journal entry every day** (5 a day): rank 2 on day 12, rank 3 on day 76, settles around 166, just into rank 3.
- **Two daily actions on one stat** (20 a day): rank 2 on day 3, rank 3 on day 9, rank 4 on day 20, rank 5 on day 46 (about 6½ weeks), settling around 667.
- **Stopping everything from rank 5:**
  - from two daily actions for 90 days (624 points): rank 4 after 8 days, rank 3 after 25, rank 2 after 47, rank 1 after 83 (about 12 weeks).
  - from the most a stat can hold (30 a day for a year, 1000 points): rank 4 after 23 days, rank 3 after 40, rank 2 after 63, rank 1 after 99.

The spec's own estimates hold (daily habit 6 / 20 / ~2½ months; 4 a week 9 days and rank 3; two actions 9 days / 20 days / 6½ weeks; back to rank 1 in about 3 months). The one spread: "rank 4 after 10–17 days" from rank 5 is 8–23 days depending on how far above 500 the stat was.

**Questions for the sign-off:**
1. Is it right that a single daily habit tops out at rank 4, and rank 5 needs two things feeding one stat (or 15+ points a day on average)?
2. Is a 2-week break costing about one rank (from rank 3–4) the right amount, or should stats settle more slowly (e.g. keep 98% a day: half-life about 34 days)?
3. Journal entries at 5 points: a daily entry reaches rank 3 only after about 2½ months. Keep, or raise to 10?
4. Plan decision D1 replaced the parent spec's "fixed points a day with a ceiling" with the 97% keep. Keep the percentage?

## Must do at the start of Plan 7 (Canvas + frames)

- Sheets with text fields now sit above the keyboard anywhere (K1 fix). Plan 7's sheets (sticker tray, templates) get this for free; don't nest a vertical ScrollView in a Sheet.
- Life stats emits `lifestats.changed { statIds, day }` from inside its queue: a handler must enqueue and return (CLAUDE.md gotcha). Gamification already rechecks on it.
- `gamification.unlocked { achievementId, pluginId, tier, day }` remains the hook for achievement stickers; Life stats' rank trophies (Rank up, Well rounded, Rank five, All-rounder) now fire it too.

## Final review fix wave

Findings from the whole-branch review, fixed in place. Device checks on emulator-5554 (Metro 8082).

- **F1** Decay-window figure: 0.97^400 is about 5.1e-6, so "about 0.0005%" (outcome doc and spec). Done.
- **F2** Point values live as literals in each plugin's `lifestats.ts`; `POINTS` only mirrors them (`src/plugins/index.test.ts` pins both). The "one-line edit" claim, the checkpoint table rows and CLAUDE.md's `src/plugins/lifestats/` entry now say so. No code change.
- **F3** The Life stats emoji shortcuts had a red heart; now 💛 (`stats-screen.tsx`). A test checks that 💛 is offered and ❤️ is not. The outcome note that blamed core's starter list is corrected. On device the shortcut row shows 💛.
- **F4** Me card: the whole-card button is gone. Heading is a header, the chart and each row keep their rank labels, and a separate "Open Life stats" row at the foot (like Gamification's trophy-case row) opens `/lifestats`. Tests cover the header role, the labels and navigation. On device: heading, chart label, row labels and the button are separate nodes, and the button opens the Life stats screen.
- **F5** The emoji button calls `Keyboard.dismiss()` first. Test spies on it. On device: with the keyboard up in the name field, tapping the emoji button hides the keyboard (`mInputShown=false`) and "Use this" is fully on screen.
- **F6** `remove`, `restore` and `add` emit `lifestats.changed { statIds: [id], day }` after the commit, inside the queue (nothing is emitted for a no-op remove or restore). Service tests cover all three plus the no-op cases, and a host test in `src/plugins/index.test.ts` shows removing the only rank-1 stat leads to the `lifestats.well-rounded` unlock after `gamificationSettled()`.
- **F8** `sheet.tsx`: mis-indented `paddingTop` fixed.
- **F9** `sheet.tsx` comment and this doc: the keyboard top is read once when the sheet mounts; the listeners track it afterwards.
- **F11** Re-checked on device: typed extra text in a stat's edit sheet, closed it with the backdrop (and again with Back), reopened the same stat: the field showed the original name both times. Not reproducible, so the T7 note was removed.
- **T4-m1** `src/plugins/habits/lifestats.ts`: the invisible U+FE0F in the regex is now the escape `\uFE0F`; behaviour unchanged, habits tests pass.

**Parked:** F7, the fix-slips sheet's Done button sits at the end of the sheet's scroll (Back and the backdrop still close it). F10, no host test for the upgrade boot (ordering verified by reasoning).

## After the final review (user rulings, 2026-12-02)

- Numbers checkpoint: approved as they are; revisit with real usage.
- Rank-up banners: stick to spec §2. `RewardsContribution.quiet` (new, optional) makes a plugin's unlocks skip the banner while still counting, emitting `gamification.unlocked` and showing in the trophy case; Life stats sets it. Tests: `gamification-service.test.ts` (a quiet source unlocks and emits with no unlock celebration) and `lifestats/rewards.test.ts`. A level-up the trophy XP causes still shows Gamification's level banner.
- Recovery's first-boot catch-up paying clean days from before Life stats existed (small, capped at 30 a stat a day): accepted.
