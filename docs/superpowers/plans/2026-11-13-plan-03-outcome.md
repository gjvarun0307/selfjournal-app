# Plan 3 (Habits): outcome and handoff

*Completed 2026-11-13 on branch `plan-03-habits` (not merged, not pushed).*

**Status:** all 10 tasks done. 385 tests pass (47 suites) and `tsc` is clean. Lint is not run (see R-D). Task 10's on-device checks on the Android emulator (API 37, `Medium_Phone`, dev build, Metro on 8082): the 10 brief checks all pass; of the 9 extra checks (A–I) from earlier reviews, A, D, E, G and H pass, B, C and I pass with notes, and F (keyboard) couldn't be tested as asked on this emulator. No check failed. No app code changed in Task 10.

## On-device results

Run on 2026-11-13 on emulator-5554 after `npx expo prebuild --clean` (app.json unchanged). The emulator's Gboard runs in its hardware-keyboard mode (a small floating toolbar, no full soft keyboard); emoji were entered with its emoji palette, and "pasting" means copying text from another field with Ctrl+C and pasting with Ctrl+V. The host clipboard doesn't reach the emulator.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Create from a starter; pasted emoji; starting sheet → entry → blue ring on today | Pass | "Practise an instrument" starter, renamed "Piano", emoji 🎹 via the emoji sheet, Started set to Mon Nov 2. "Start this habit" landed on the Habits tab with the starting sheet ("🎹 Piano · starts today", "Want to write a few words about starting?"). "Write about it" opened the Habit win editor (Habit "Piano", placeholder "Every story has a first page. Want to write this one?"); Save returned to the habit page (`returnTo` `/habits/<id>`), where Nov 13 reads "November 13, has a journal entry, today" with the small blue ring. |
| 2 | Tick: haptic + sheet + question; Write about it → save → `/habits`; blue dot opens the entry | Pass | Ticked `Tea "chai" 100% 🍵` (a habit with no entry today). `dumpsys vibrator_manager` logs an `app.selfjournal` vibration at the tap (08:16:28, 50 ms step). The sheet showed "✨ Tea "chai" 100% 🍵 · done today", "The first one. Here's to many more.", "How did you feel before, and how do you feel now?", Not now / Write about it. Write about it → the editor (prompt as placeholder) → Save landed on the Habits tab. The habit page shows Nov 13 "done, has a journal entry" (filled blue dot); tapping it opened that entry with its chip. |
| 3 | Untick from "Done today"; day empties; the entry stays | Pass | Unticked Tea from the expanded "Done today (1)": it moved back to "Later today" with no confirmation. Its page reads "Days done, 0" and Nov 13 "has a journal entry" (ring only). The Journal tab still lists the Habit win "Calmer now" with its chip. |
| 4 | Morning versus evening ordering | Pass | At 08:14 local: "This morning" (Piano, Usually Morning) above "Later today" (Tea, Usually Evening). Then, with `adb root`, `auto_time 0` and the clock set to 19:30 the same day: "This evening" (Tea) first, then, after unticking Piano, "Still open from earlier" (Piano), then "Done today". Piano was re-ticked and automatic time restored (`auto_time 1`, `adb unroot`). |
| 5 | Pause a past range: hatched days, dots kept; Resume | Pass | Marked Nov 5, 6, 9, 10 done from the day sheet, then Pause… From Nov 4 Until Nov 10. Nov 4–10 hatched ("paused"); 5, 6, 9, 10 keep their green dots ("done, paused"); Days done stays 5. A second pause from today "Until I resume" showed "Paused since Nov 13" + Resume; Resume removed it and today is no longer paused, while Nov 4–10 stay paused (7 days). |
| 6 | Reminder fires generic; tap opens Habits; tick removes today's later reminder | Pass | Tea reminders 8:30 AM and 8:30 PM; `dumpsys alarm` showed 57 `app.selfjournal` alarms (28 days × 2 + the 20:00 journal reminder). App in the background, it posted at 08:33 (inexact window): tag `habits.<id>.2026-11-13.0830`, channel `reminders`, `vis=PRIVATE`, title "SelfJournal", body "A gentle nudge from SelfJournal." Tapping it in the shade opened the Habits tab. Ticking Tea: the 2026-11-13 20:30 alarm disappeared (tomorrow's 08:30 and 20:30 remain; 57 → 55 after the 08:30 one fired). |
| 7 | Journal Add entry → Habit win → picker of today's done habits → chip | Pass | Type picker → Habit win → "Which habit is this about?" listing only Piano (the only habit done today then). Picking it opened the editor ("How did it feel this time?"); the saved card shows "🎹 Piano" and the app returned to the Journal tab. |
| 8 | Habits off/on; Journal off | Pass | Habits off: tab bar is Journal / Recovery / Me; Habit win is gone from the type picker (existing Habit win cards still list with chips); `dumpsys alarm` drops from 83 `app.selfjournal` alarms to 1 (the journal 20:00). Back on: the tab and Habit win return and the count is 83 again. Journal off: re-ticking "Go for a walk" shows only "🚶 Go for a walk · done today, The first one. Here's to many more." (no question, no Write about it); Piano's page shows Nov 13 "done, today" (no journal state) and its day sheet offers only Unmark; the legend has no journal items. Journal's 20:00 alarm is cancelled while it is off and returns when it is back on. |
| 9 | Lock with the tick sheet open | Pass | PIN 2468 set. Ticked "Go for a walk" (sheet with "Write about it" open), Home at 08:46:30, waited 36 s, relaunched with `monkey`. `uiautomator dump --compressed` shows only the PIN pad ("Welcome back", "Enter your PIN to open your journal.", digits, Unlock, Forgot PIN?) plus the dev-client Tools button. A plain dump still contains the hidden sheet text, as expected. After unlocking, the sheet is still open. |
| 10 | DB encrypted | Pass | `head -c 16 files/SQLite/selfjournal.db \| xxd` gives `83b3 b109 c429 f8d5 …`, not "SQLite format 3". |

### Extra checks from earlier reviews (A–I)

| # | Check | Result | Evidence |
|---|---|---|---|
| A | Editor params survive the JSON round trip | Pass | Habit named `Tea "chai" 100% 🍵` (quotes, `%`, emoji). From the tick sheet, the editor's Habit field read exactly `Tea "chai" 100% 🍵` and the placeholder was the question. The saved entry's chip reads `✨ Tea "chai" 100% 🍵` on the card and in the detail view; the habit page title shows the same name. |
| B | Emoji sheet on Hermes | Pass, with a note | Pasting "Hello 🎹" gave 🎹. Pasting "Piano" kept the previous emoji and showed "That doesn't look like an emoji. Try your keyboard's 😊 key." Gboard's only copyright symbol is the emoji form ©️ (U+00A9 U+FE0F); pasting "©️2024" was accepted as ©️, which is correct for the emoji form. The text-style © (no VS16) couldn't be entered on this emulator, so the known minor (text-style symbols accepted) was not reproduced on device. |
| C | Tick moment feel | Pass, with a note | The haptic is logged by `dumpsys vibrator_manager` (checked for the Tea tick). The sheet was fully in place in a screenshot taken 350 ms after the tap. The scrim visibly dims the list in light mode (grey-beige over the cream background) and in dark mode (darker over the dark background). How smooth the slide in and out feels can't be judged from adb screenshots; that needs a look by hand. |
| D | `dismissTo` with `started` lands on the tab and shows the starting sheet once | Pass | Three times ("Piano", `Tea "chai" 100% 🍵`, "Go for a walk"): "Start this habit" landed on the Habits tab with the starting sheet. After "Not now" or after returning from the habit page, revisiting the tab didn't show it again. |
| E | Started date dialog | Pass | Picked Mon Nov 2 in the new-habit dialog (future days greyed and not selectable); the row read "Started, Mon, Nov 2" and the habit page reads "Since Nov 2" (no off-by-one). On edit, with the earliest check on Nov 5, tapping Nov 6 didn't change the selection and Nov 5 did; Nov 6 onwards are greyed. `showVariantToggle`: the dialog shows no pencil/keyboard toggle, just the calendar with Cancel/OK. |
| F | Keyboard over fields | Note | Not testable as asked: this emulator's Gboard is in hardware-keyboard mode and only shows a small floating toolbar on the left edge, so it never covered the Tiny version / Why fields or the Save bar. Its emoji palette is a floating panel: in the emoji sheet it covered the top of the sheet but the emoji field stayed visible below it; on the form it covered the middle of the form while the Name field stayed visible. Needs a check on a device with a soft keyboard. |
| G | Calendar look | Pass | Light and dark: green dots (done), filled blue dot (done with an entry), small blue ring (entry only), hatch drawn inside each paused day's circle (no bleed into neighbours), today outlined, future days dimmed, legend "Done / Done, with a journal entry / Journal entry / Paused". Note: the today outline uses the same blue as the journal markers. |
| H | Cold-start tap | Pass | Added an 8:40 AM reminder, Home, then killed the process (`run-as … kill -9`; `am force-stop` would also cancel the alarms). The alarm fired at 08:43 (it started the process to post); I killed the process again so the tap was a true cold start. Tapping the notification: "Opening SelfJournal", then the PIN pad; after 2468 the app opened on the Habits tab. The cold-start route lands. |
| I | Sync cost with ~20 habits × 3 times | Pass, with a note | 20 habits: Piano, Tea (3 times), Walk, and 17 "Bulk" habits made through the form with 9, 10 and 11 AM (18 habits × 3 times, about 1,500 candidate reminders). `dumpsys alarm` levels off at 401 `app.selfjournal` alarms (the 400 cap plus the journal reminder) from the 4th Bulk habit on. Ticking Bulk1 while polling the count: unchanged for about 1.0 s, then it falls from 401 to 3 over about 2.1 s (cancel one by one), climbs back to 401 over about 2.2 s, and is stable 5.4 s after the tap. The tick sheet appeared at once. Ticking a second habit 0.8 s into that re-plan, and a third right after, opened their sheets promptly while the count was still moving (177 mid-plan), and a second sync followed and ended at 401 again. Note: for about 2 s per change the planned reminders are partly absent, and every change cancels and re-adds all 400 alarms. Bulk habits deleted afterwards. |

Other things seen on device:
- Android Back closes an open Habits sheet (emoji sheet, day sheet) without leaving the screen, once the keyboard is down.
- The starting sheet says "starts today" even when Started was set to Nov 2 (R-F, as expected).
- Re-ticking a habit after unticking its only check shows "The first one. Here's to many more." again (the count went back to 0 and up to 1). Consistent with counts that only reflect checks; noted for the final review.

## Known gaps (accepted)

- An entry deleted while Habits is off leaves a stale `habit_entry_links` row; opening it shows Journal's calm "This entry isn't here any more." screen (§11.3).
- A habit renamed (or given a new emoji) while Journal is off keeps its old chip label on existing Habit win entries. Journal only listens to `entryLink.labelChanged` while it is on, and the event isn't replayed when it comes back (final review M-1). The chip is a snapshot, so nothing breaks.

## Final fix wave

Fixes from the final whole-branch review, commits `21265fe..d836c90` on `plan-03-habits` (this section is the next `docs:` commit). `npm test`: 385 → 405 tests (47 → 48 suites), `tsc` clean.

| Finding | Change |
|---|---|
| I-1 | Reminder sync is now a diff. `Notifier` gained `scheduledIds(prefix)` and `scheduleManyAt(items, content)` (one channel call per batch). `runSync` reads the scheduled `habits.*` ids once, cancels only ids no longer planned (first, so the count stays under the cap), then schedules only the missing ones. The queue, the 400 cap and deactivate's cancel-all are unchanged. |
| I-2 / R-F | The starting sheet reads `<emoji> <name> · started <short date>` when Started isn't today (same `shortDate` as the habit page). `nextLine` takes a skip list; the tab skips `STARTED_TODAY_LINES` (the "day it began" line) for a backdated start. |
| Follow-ups | Tests run in `Europe/London` via `jest-global-setup.js` (a `process.env.TZ` set inside a test file has no effect in Jest), and the reminders DST test now asserts that its window crosses a UTC-offset change. Habits `remove()` notifies in a `finally` and only warns if clearing `anniv.<id>` fails, so the habit page still goes back. Journal's `LinkChip` has `maxWidth: "100%"`/`flexShrink: 1` and stays on one line. |
| M-4 | The Habit win picker with no active habits shows "There are no habits yet." / "Add one, and you can write about it here." with **New habit** (replaces the picker with `/habits/new`) and **Go back**. |
| M-1 | Documented: a rename made while Journal is off keeps the old chip label (Known gaps above, CONTRIBUTING). |

Device recheck on 2026-12-01, emulator-5554 (`Medium_Phone`), existing dev build (no native change), Metro on 8082. Alarms were read with `dumpsys alarm`, counting unique `app.selfjournal` alarm objects (`grep -c` prints each alarm twice on this image: 83 alarms = 166 lines). The alarm object id shows whether an alarm was kept or re-created.

| # | Check | Result | Evidence |
|---|---|---|---|
| 6 (re-run) | A tick removes only today's later reminder | Pass | Piano, Tea (08:30, 20:30) and Go for a walk: 83 alarms. Ticking Tea at about 15:00 removed exactly one alarm (`dc4de62`, 2026-12-01 20:30). The other 82 kept their alarm object ids, so nothing was cancelled and re-added. Unticking Tea later added back one alarm (2026-12-01 20:30) and changed nothing else. |
| I (re-run) | ~20 habits × 3 times: the count doesn't dip and the sync is quick | Pass | Added 17 "Bulk" habits with 9, 10 and 11 PM reminders (20 habits). The count levelled at 401 (400 cap + the journal reminder) from Bulk4 on. Ticking Bulk5 while polling every ~0.3 s: 398 at 0.34 s (its three 21:00–23:00 alarms for today, no longer planned, cancelled first), 401 at 0.88 s, then stable. The final diff was exactly 3 removed (today 21:00/22:00/23:00) and 3 added (Dec 8 22:00, which moved into the 400 cap), with the other 395 alarm ids unchanged. A second tick (Bulk6) gave the same result: 401 again by 0.79 s. Before the fix the same tick dropped to 3 alarms and took about 5.4 s to settle. Planned reminders never went missing: only the three stale ones were cancelled. All Bulk habits were deleted afterwards (back to 83 alarms). |
| R-F | Starting sheet copy | Pass | A new habit with Started left at today: "✨ Bulk1 · starts today". A new habit "Backdated" with Started set to Mon Nov 16: "✨ Backdated · started Nov 16". Its Write about it prompt was "How are you feeling, right at the start?". That habit was deleted afterwards. |

## Decisions made in the plan (approved by the user)

| # | Decision |
|---|---|
| H1 | Core moves: `days` → `src/core/days/days.ts`; the notifier and its `Notifier`/`PermissionState` types → `src/core/notifications/`; `InlineConfirm` → `src/core/ui/inline-confirm.tsx`. Journal imports them from core. |
| H2 | The `/journal/edit` contract lives in core (`newEntryHref`, `parseNewEntryParams` in `src/core/entry-links.ts`). `prefill` and `link` travel as JSON strings. New params: `prefill`, `link`, `prompt`, `returnTo`. After saving a new entry the editor goes to `returnTo` (default `/`). |
| H3 | All Habits sheets (tick, day, pause, emoji, starting prompt) are in-tree overlay views, not RN `Modal` or `@expo/ui` `BottomSheet`, so they sit under the lock overlay. Date and time picker dialogs close when `locked` turns true. |
| H4 | Reminders are capped at the 400 soonest across all habits (Android allows 500 alarms per app; Journal uses 1). |
| H5 | Notification taps open `data.url` (Habits reminders carry `"/habits"`) through a core hook in the root layout. The journal reminder carries no url. |
| H6 | Week = Monday–Sunday. `weekStart(day)` in core `days`. |

## Decisions made during the build (check these)

| # | Decision | Why | If wrong |
|---|---|---|---|
| R-A | `startRoute` was set on `habits.win` in Task 8, not when the type was first contributed. | `/habits/win` didn't exist before Task 8, and typed routes reject a route that doesn't exist. | None; checked on device (#7). |
| R-B | Stub route files were added in Task 6 for habit routes whose screens came later. | Typed routes need the files before anything links to them. | None; all stubs were replaced by real screens. |
| R-C | The Habits tab consumes the `started` param (shows the starting sheet once, then clears it). | `dismissTo` delivers the param to the nested tab route; the tab owns the one-time prompt. | None; checked on device (D). |
| R-D | Typed routes regenerated by starting Metro on 8082 (8081 is busy); commits carry no trailers; `npx expo lint` not run. | Local setup; lint would install ESLint and write a config. | "Set up ESLint" stays deferred. |
| R-E | Done today wins over paused today in `todayView` (a habit ticked today and paused today shows under "Done today"). | A check is real progress; the habit must stay visible so it can be unticked. | The habit would vanish while done. |
| R-F | The starting sheet's "starts today" copy is kept even when Started is backdated. | Left to the final review. | Fixed in the final fix wave: a backdated habit reads "started <date>" and skips the "day it began" line. |

## Deferred findings

Triaged by the final whole-branch review (2026-12-01). Fixed before merge: I-1 (reminder re-sync), I-2/R-F (backdated "starts today"), M-1 (documented), M-4 (win picker empty state), the reminders TZ pin, `notify` in `finally` on habit delete, and the `LinkChip` width cap. All of the following stay deferred; none blocks merge.

**From the final review**
- M-2: today's calendar outline uses the same `accent` ring the legend calls "Journal entry". Outline today with `colors.text`/`colors.border` instead.
- M-3: the habit calendar can't go back before the Started month, so an entry ring on an earlier day can't be seen. Use `min(startedOn, earliest linked-entry day)`.
- M-5: the tab's sections don't reorder when 12:00 or 17:00 passes while the tab stays in front (the hour is re-read on focus/resume only).
- M-7: untick then re-tick re-emits `habit.completed` (and `habit.weeklyGoalReached` for weekly habits). Correct for Plan 3; Plan 5 must award at most once per `(habitId, day)` / `(habitId, weekStart)` and never take XP away.

**Code and structure**
- Lift `Sheet` and a shared `PillButton` to `src/core/ui/` (the pill button is duplicated six times; the habit link row twice). While there, hide content behind an open sheet from TalkBack (`importantForAccessibility="no-hide-descendants"`); `accessibilityViewIsModal` is iOS-only.
- `habit-form-screen.tsx` is about 830 lines; split out the reminders section.
- One `frequencyText` ("1 × a week" vs "Once a week") and one date helper module (locale `longDate` vs English month constants).
- Resume is `removePause` + `addPause`, not atomic; add `endPause(pauseId, until)` in one transaction.
- `indexLink` existence check and insert are two queue items (a tiny orphan-row race); use `INSERT … SELECT FROM habits`.
- Edit mode loads all check days to find the earliest; expose `SELECT MIN(day)`.
- Duplicate links in one journal create would violate the PK and roll back the save; dedupe when multi-link lands.
- Calendar geometry literals (`space.sm - 2`, gap 2, border 1.5, hatch offsets tuned to 36 dp).
- No boot-time cancel of `habits.*` if the app is killed within ~1 s of turning Habits off; no AppState-active re-sync (matches §10; now cheap enough to add).
- The listener path in `use-notification-routes` calls `router.push` unguarded (the cold-start path is guarded).
- `remindersSettled` test helper is exported from production `reminders.ts`.

**Copy**
- Some lines assume context: "Was it any different from last time?" / "How did it feel this time?" can show on a first check; "Why X, and why now?" can read as challenging.
- Name-in-sentence lines read awkwardly for verb-phrase names ("Brush teeth at night").
- `lastEmoji` accepts text-style symbols (©, ™, VS15 forms); not reproducible with Gboard.
- Re-ticking after unticking the only check shows "The first one…" again (honest counts; accepted).

**UX and navigation**
- Back from the new-habit form leaves the starter flow (picker and form share one route).
- The notification permission request repeats on each added time while not granted (Android returns without a dialog once denied).
- Empty-state strings differ between screens; the win route's `?day=` isn't validated; PauseSheet Remove has no double-tap guard (idempotent).
- Failed loads leave a blank body; 2–3 loads on mount plus N+1 per-habit queries; the empty Habits tab shows two "New habit" buttons.
- Tick circle may briefly un-fill if the reload lands late; the haptic fires even when `check` returns `added: false` (not reachable from the tab).
- Keyboard over form fields (device check F) still needs a phone with a soft keyboard.

**Tests and validation**
- DST `weekStart` tests can't distinguish calendar from ms arithmetic; schedule ordering/coverage gaps; no month-end anniversary test; calendar colour mapping untested (device check G covers it); `relabelLinks` with no rows untested.
- `parseNewEntryParams` and the habits service validate day keys by regex only (accept `2026-02-30`).
- Test hygiene: a day-screen notifier mock lacks the newer methods; a habits test imports `journal-service` directly; one test reads RNTL fiber internals; TDD RED wasn't shown for the Task 7 hand-over files.
- ESLint isn't set up (`npx expo lint` in CLAUDE.md doesn't run yet).

## Must do at the start of Plan 4 (Recovery)

- Recovery should reuse what Plan 3 moved to core instead of copying: `@/core/days` (`weekStart`, `daysBetween`, `addMonths`, `useToday`), `expoNotifier.scheduleAt`/`cancelByPrefix` with `recovery.`-prefixed ids, `<InlineConfirm>`, and the in-tree sheet pattern (H3). If Recovery needs a sheet, lift `src/plugins/habits/screens/sheet.tsx` to `src/core/ui/` first rather than importing it from Habits.
- Recovery's Recovery note and Slip reflection entries should start through `newEntryHref` with a `link` (`pluginId: "recovery"`), and Recovery should index its links from `journal.entryCreated`/`journal.entryDeleted` like Habits does.
- The alarm budget is shared: Habits takes up to 400 and Journal 1 of Android's 500 per app. Decide Recovery's share before it schedules anything.
- Lift `Sheet` and a shared `PillButton` to `src/core/ui/` and add the TalkBack hiding (deferred list) before Recovery builds its own sheets.
- Recovery's reminders should use the diff pattern (`scheduledIds` + `scheduleManyAt`), not cancel-all then re-add.
- Decide the open items in the deferred list before reusing the same copy patterns (R-F is fixed).
- For Plan 5 (Gamification): `habit.completed` and `habit.weeklyGoalReached` can repeat for the same day or week after an untick (M-7); award at most once.
