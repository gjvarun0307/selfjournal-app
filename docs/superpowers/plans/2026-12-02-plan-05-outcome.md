# Plan 5 (Gamification): outcome and handoff

*Completed 2026-12-02 on branch `plan-05-gamification` (not merged, not pushed).*

**Status:** all 10 tasks done (commits `6b12ce5..950068f` plus this `docs:` commit). 707 tests pass (85 suites) and `tsc` is clean. Lint is not run (ESLint is still not configured). Task 10's on-device checks on the Android emulator (`Medium_Phone`, emulator-5554, dev build, Metro on 8082): 10 of the 11 brief checks pass. One failed: #8 (turning Gamification off while the app runs leaves its Me section and its banner overlay in place; both only follow the switch after a restart). The XP and unlock half of #8 passes. No app code changed in Task 10.

## What was built beyond the plan

- `GestureHandlerRootView` at the app root (Task 9; there was none, and the banner's fling needs it).
- `src/screens/me/me-screen.tsx` replaces the Me placeholder: enabled plugins' `meSection`s by `order`, then Settings. `src/screens/placeholder.tsx` is now unused (final review triage).
- CONTRIBUTING gained "Contributing rewards" and "Me sections and overlays" (Tasks 2–4) and, in this task, `ctx.plugins` and the "never await work queued behind the emitter" rule.

## On-device results

Run on 2026-12-02 on emulator-5554. The installed dev build (from Plan 4, 2026-12-01) loaded the new JS from Metro on 8082; no rebuild or prebuild was needed (no new native modules). Screens were read with `uiautomator dump --compressed` (FLAG_SECURE blanks screenshots) and driven with `adb shell input`. Each dump takes 1.5–3 s, so a 4-second banner is only caught if the dump starts right after it appears. No clock change was needed: past days were set through the habit calendar, the Journal day pager and the behaviour form's date dialog. Checks 1–8, 10 and 11 ran on the Plan 4 test data. That data already had First step, One week and Thirty days, so #9 (and the level-banner tap in #5) ran after `pm clear app.selfjournal` on a fresh install (PIN 2468 set again).

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | History check at first start; one collapsed banner after the PIN; Me shows the level | Pass | Cold start, PIN 2468 → Journal with banner `🏆 8 trophies unlocked` (dump 0.8 s after Unlock). Me: "Level 3", "70 / 150 XP to level 4" (220 XP = 6 bronze × 20 + 2 silver × 50, so unlock XP only, no back-pay); recent: Kept going (silver), Thirty days (silver), One week (bronze); "Trophy case · 8 earned". Trophy case: Journal 1 of 8 (First page), Habits 3 of 7 (Something to grow, First tick, Better late than never), Recovery 4 of 7 (First step, One week, Thirty days, Kept going). The boot run also crossed into Level 3, but no "⭐ Level 3" banner was seen after the collapsed one. The next dump came after the Me tab tap, about 7 s in, so the banner could have come and gone. Not conclusive (see #5 for level banners). |
| 2 | Entry +10; a 4th entry the same day adds none | Pass | Four "Feelings" entries today: Me went 70 → 80 → 90 → 100 / 150. The 4th entry made 10 entries, and its banner `📚 Bronze · Ten pages` showed. XP went 100 → 120, which is the bronze unlock (+20) with no +10 for the entry (cap 3 per day). |
| 3 | Tick, untick, re-tick → XP once | Pass | Stretch ticked → 120 → 130; unticked from "Done today" → 130; re-ticked → 130. |
| 4 | Tick for 8 days ago → no XP; Fifty ticks still moves | Pass | Piano page → calendar → November → Nov 24 → Mark done ("Marked done.", the calendar reads "November 24, done", Days done 5 → 6). Me stays at 130 / 150. Trophy case: "Fifty ticks, silver, 11 of 50" (was 9 before today's Stretch tick and the Nov 24 tick); Habits' Thirty days 6 → 8 of 30. |
| 5 | Level-up shows "⭐ Level N"; tap opens Me | Pass | Ticking Piano (+10) then Water (+10) → banner `⭐ Level 4` (dump 0.9 s after the tick); Me "Level 4, 0 / 200 XP to level 5". The first taps on a level banner landed after it had gone (dump timing). On the fresh install a behaviour backdated to Dec 1, 2025 showed `🏆 3 trophies unlocked` and then a level banner. Taps at y=147 every 0.7 s opened the trophy case (the collapsed banner), then Me: "Level 5", "170 / 250 XP to level 6". Note: `router.push("/me")` pushes a second tabs screen. Back from that Me went to Journal, and Back again went to the trophy case under it. An unlock banner's tap (First page) opened the trophy case. |
| 6 | Banner while the app locks: only the PIN pad; banner after unlocking | Pass | New behaviour "Gambling" backdated to Dec 1, 2025 → Save → the dump showed `🌅 Gold · One year` → Home at 11:21:04 → relaunched with `monkey` at 11:21:42 → the dump at 11:21:47 has only the PIN pad ("Welcome back", digits, Unlock, Forgot PIN?) plus the dev-client Tools button. After the PIN: `🛤️ Platinum · Long road`, then `⭐ Level 6`. One year did not replay: its 4 s ran out during the 30 s grace period, behind the privacy cover (T9-m5). A first attempt (Save tapped 0.4 s before Home) is not counted. The dump 2 s after relaunch still showed the behaviour form with no PIN pad and no cover, and the PIN pad appeared on the next tap. That looks like the save and the AppState events being handled late after resume. Worth a look in the final review. |
| 7 | Trophy case: groups, "N of M", tier labels, progress, hidden count; Habits off | Pass | Groups "Journal · 1 of 8", "Habits · 3 of 7", "Recovery · 4 of 7". Platinum first with progress ("Bookbinder, Platinum, 1 / 6"). Rows show the tier label (Bronze/Silver/Gold/Platinum) and "Earned Dec 2" or "6 / 10"; a locked target-1 trophy reads "locked" (Picture this). "1 hidden trophy" under Journal (Night owl). Habits off (Settings › Plugins; the tab bar becomes Journal / Recovery / Me): "Habits · 3 earned", "Turned off in Plugins", only Something to grow, First tick and Better late than never; no Gardener, no locked rows, no hidden count. Habits back on afterwards. |
| 8 | Gamification off → Me only Settings, no banners; tick; on → no XP for the tick, new trophies unlock | **Fail** (Me section and overlay); XP and unlock part passes | **Failure:** with Gamification switched off in Settings › Plugins (`checked="false"`), Me still showed "Level 6", "50 / 300 XP to level 7", Recent trophies and the Trophy case row, also after switching tabs and back. After a cold restart with it off, Me showed only Settings. Switching it back on during that run did not bring the section back, and an unlock made in that run ("A week of pages") never showed a banner. That celebration was then lost on the next restart; the award itself is stored. **Probable cause:** the React Compiler (`experiments.reactCompiler`) memoizes `host.meSections()` in `me-screen.tsx` and `host.overlays()` in `plugin-overlays.tsx`. Both call `useEnabledPlugins()` only to re-render and drop its result, so the memo depends only on the stable `host`. Using the returned ids (or `"use no memo"`) should fix both. Jest doesn't catch it. The tab bar, which uses the ids, updates correctly. **Passing part:** with it off, Read a few pages ticked (tick sheet, no banner) and a "Feelings" entry with a photo saved (no banner). Back on: banner `📷 Bronze · Picture this` within 0.6 s. Me went from 50 to 70 / 300 (+20 for the unlock, nothing for the tick or the entry). |
| 9 | Behaviour backdated 40 days unlocks First step, One week, Thirty days at once (collapsed) | Pass (fresh install) | Couldn't run on the Plan 4 data, which already had all three (#1). After `pm clear`: Recovery → New → Alcohol starter, no wins, since Fri Oct 23 → Save → the page reads "In recovery since Oct 23 · 41 days" and the banner `🏆 3 trophies unlocked`. Then `⭐ Level 2`; Me went from Level 1 "0 / 50" to 90 XP (20 + 20 + 50; no clean-day XP for days before the behaviour was added). The trophy case later lists First step, One week and Thirty days as earned. |
| 10 | No notification mentions XP, levels or trophies | Pass | `dumpsys notification --noredact`: no SelfJournal notification posted at the time. All 137 scheduled requests in `shared_prefs/expo.modules.notifications.SharedPreferencesNotificationsStore.xml` (109 `habits.*`, 27 `recovery.*`, 1 `journal`) were base64-decoded: titles "SelfJournal", bodies "A gentle nudge from SelfJournal." (136) and Journal's reminder. No match for xp/level/troph/unlock/gamif. |
| 11 | DB encrypted | Pass | `adb exec-out run-as app.selfjournal head -c 16 files/SQLite/selfjournal.db \| xxd` → `83b3 b109 c429 f8d5 94e5 6b28 98a2 0483`, not "SQLite format 3". |

Other things seen on device:
- Journal's past-day window, also seen on device: entries for Nov 29–23 (7 past days) moved XP 820 → 910. That is +40 for Nov 29–26 (in the window), nothing for Nov 25–23, and +50 for "A week of pages".
- Banner gestures (T9-m2): a slow swipe up (250 ms) dismissed the "Ten pages" banner and stayed on Journal. A fast swipe (80 ms, y 170 → 30) on "Picture this" opened the trophy case, as if tapped. A second fast swipe was not conclusive (the banner had probably gone).
- Once, a single banner tap left two trophy cases on the stack (Back led to a second trophy case). It could not be reproduced on purpose. It may be the tap and fling both firing (T9-m2).
- Metro logs two require cycles at boot: `app-provider → plugins/index → gamification/index → screens/me-section → use-gamification → app-provider`, and the same through `unlock-banner → screens/lock`. They are harmless today.
- Slide speed (T9-m3) could not be judged: FLAG_SECURE blanks screenshots while a PIN is set.
- The Plan 4 test data was replaced by the fresh install used for #9: an app PIN of 2468, Alcohol (since Oct 23), Gambling (since Dec 1, 2025), habit Stretch, about 12 Journal entries, Level 6.

## Decisions made in the plan

| # | Decision |
|---|---|
| D1 | Boot order (§5): the host's context `emit` awaits a `started` promise that resolves after `doStart` has activated every enabled plugin. No plugin changes. |
| D2 | Archived windows are stored (`recovery:003`, `recovery_archived_ranges`), so `removeSlip` never emits `cleanDay` for a day inside a past or current archived window. |
| D3 | Rewards contract in `src/core/rewards/types.ts`; the host validates it like entry types and exposes it through `ctx.plugins.rewardSources()` (every plugin, with `enabled`). Gamification subscribes to the events of every rule; events of turned-off plugins never fire (the host gates emits). |
| D4 | Award keys: XP `xp:<ruleId>:<rule.key(payload)>`; unlocks `unlock:<achievementId>`. Platinum ids are `<pluginId>.platinum`. One row per award; total XP is `SUM(xp)`. |
| D5 | Gamification handles events off the emitter's path: handlers enqueue work on the service's single queue and return. `gamificationSettled()` resolves when the queue is empty (tests and the banner use it). |
| D6 | Journal emits `journal.entryUpdated { entryId, day }` after an edit commits (a photo added on edit re-checks "Picture this"). |
| D7 | Celebrations (unlocks, level-ups) are buffered in the service until the overlay takes them, so unlocks found at boot still show once the app is unlocked. Collapse: 3 or more unlocks waiting → one "🏆 N trophies unlocked"; several level-ups → only the highest. |
| D8 | Trophy case route: `/gamification/trophies` (`src/app/gamification/trophies.tsx`). |

## Decisions made during the build (check these)

| # | Decision | Why | If wrong |
|---|---|---|---|
| R1 | Task 4's `index.test` checks the `ALL_PLUGINS` wiring with the migration and a fake rewards source only; the "a Habits tick reaches the award log" integration test moved to Task 5. | Habits' rewards don't exist until Task 5. | None: same test, one task later. |
| R2 | Task 1's test 4 reads "order is [cleanDay, slip], never [slip, cleanDay]". | With serialization, a catch-up already running emits the day before the slip lands, which is correct: the day was clean when processed, and consumers never take back. | One test's wording. |
| R3 | The `many` Banner type has no icon field; the UI prefixes 🏆 for `many`, ⭐ for `level`, and the unlock's own icon for `unlock`. | Keeps the plan's `Banner` type verbatim. | One prefix. |
| R4 | The tier colour sits on the dot only; the tier label is in `textMuted`. | The light-theme tier colours fall below 4.5:1 on `surface`; accessibility wins. | A style swap. |

## Deferred findings

*(Placeholder: the controller fills this in from the task reviews and the final whole-branch review.)*

## Must do at the start of Plan 6 (Life stats)

- Life stats listens to the same events Gamification does (`journal.entryCreated`, `habit.completed`, `habit.weeklyGoalReached`, `recovery.cleanDay`, `recovery.milestone`, …), with its own at-most-once keys (the same tuples: `entryId`, `(habitId, day)`, `(habitId, weekStart)`, `(behaviourId, day)`). Re-sent events must change nothing, and nothing is taken away on untick, slip or deletion. Its handlers must enqueue and return: never await a chained Recovery method or Gamification's queue from a `recovery.*` or `gamification.*` handler (CLAUDE.md gotcha).
- Its Me section uses `meSection: { order: 20 }` (Gamification is 10). Fix the #8 memo problem in `me-screen.tsx` and `plugin-overlays.tsx` first, so a second section actually comes and goes with its switch.
- `gamification.unlocked { achievementId, pluginId, tier, day }` is the hook for Plan 7's achievement stickers; it fires once per unlock, after commit.
