# Plan 4 (Recovery): outcome and handoff

*Completed 2026-12-01 on branch `plan-04-recovery` (not merged, not pushed).*

**Status:** all 10 tasks done (commits `ffe84ee..ebc4f64` plus this `docs:` commit). 592 tests pass (70 suites) and `tsc` is clean. Lint is not run (R-C). Task 10's on-device checks on the Android emulator (API 37, `Medium_Phone`, dev build, Metro on 8082): 10 of the 12 brief checks pass. Two fail: #6 (changing the Recovery reminder time in Settings › Reminders doesn't move reminders already scheduled; the rest of #6 passes) and #12 (with a full soft keyboard, the focused amount field stays behind the keyboard). No app code changed in Task 10.

## What was built beyond the plan

- Migration `recovery:002` adds a nullable `type_id` to `recovery_entry_links` (R-F). Linked rows on a behaviour's page show the date and the entry type's name (from the host's registered entry types); rows indexed before the migration show the date only.
- `src/plugins/recovery/screens/form-controls.tsx` holds the form's shared controls (chips, fields) used by the behaviour form and the wins editor.
- `src/plugins/recovery/reminders.ts` plans one reminder a day at the set time (none on a day Recovery was already opened, none when nothing is in recovery) and serializes syncs: a request during a sync folds into one more sync after it; a cancel drops a queued sync.
- Route `/recovery/pick?typeId=&day=` serves both Recovery entry types from Journal's type picker (D4, R-G).

## On-device results

Run on 2026-12-01 on emulator-5554 after `npx expo prebuild --clean` (prebuild added `ios.bundleIdentifier` and an empty `ios.infoPlist` to `app.json`; both reverted). Installed over the existing dev build, so earlier test data (Habits, journal entries, app PIN 2468) was still there. Screens were read with `uiautomator dump --compressed` (FLAG_SECURE blanks screenshots) and driven with `adb shell input`. For #1 the app's language was set to English (India) with `cmd locale set-app-locales app.selfjournal --locales en-IN` (the emulator's own locale is en-US) and the app restarted; it was reset afterwards. For #6 and #7 the clock was moved with `adb root`, `auto_time 0` and `date`, then restored (`auto_time 1`, `adb unroot`). Alarms were read from `dumpsys alarm` by `origWhen` (the dump doesn't show notification ids; posted notifications show their tag in `dumpsys notification --noredact`).

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Alcohol from its starter, ₹300 a week + 2 hours a day, since Oct 19 | Pass | Starter picker → Alcohol: 🍷, name "Alcohol", one Money win "a week", currency field prefilled `₹` (from the device locale, en-IN). Amount 300; added a Time win, 2, a day, Hours, "of time back" (preview "Each day: 2 hours of time back"). Start set to Mon 19 Oct in the date dialog. On Dec 1 the card reads "🍷 Alcohol", "In recovery since Oct 19 · 44 days", "₹1,886 saved" (44 × 300 / 7 = 1,885.7), "3 days 16 hours of time back" (88 h). |
| 2 | Slip on a past day | Pass | Log a slip → Another day → Fri 20 Nov → Log it → "It takes courage to write that down. Thank you." Wins fell by one day's share: "₹1,843 saved" (43 × 300 / 7), "3 days 14 hours of time back"; since date and "44 days" unchanged on the card and the page. Text search of both dumps for "clean" and "slip": the tab has none; the page has only "Log a slip" and "Fix a logged slip". |
| 3 | Same day again; Fix a logged slip | Pass | Logging Nov 20 again showed "That day is already logged." Fix a logged slip → "Logged days", "Nov 20" with Remove → Remove: the sheet closed (no slips left), totals back to "₹1,886 saved" / "3 days 16 hours of time back", and the Fix link is gone. |
| 4 | Slip sheet → Write about it → save → page | Pass | Slip on Wed 25 Nov → Write about it → Slip reflection editor for "Wed, 25 Nov" (fields What happened / How I feel). Saved "A busy party" → back on the Alcohol page; "From your journal" lists "Slip reflection, Nov 25". Opening it shows the "🍷 Alcohol" chip; on the Journal tab (Wed, 25 Nov) the card reads "Slip reflection", "🍷 Alcohol", "A busy party". Note: Save stays disabled until a field has text, though the type says "You can leave any of it blank." |
| 5 | Journal Add entry → Recovery note → picker | Pass | Type picker lists Recovery note and Slip reflection. Recovery note → "Which one?" / "Which part of your recovery is this about?" with "🍷 Alcohol" and "Not about one in particular". Alcohol → editor → saved "Therapy" / "Small steps count": the card has the "🍷 Alcohol" chip and the Alcohol page lists "Recovery note, Dec 1". "Not about one in particular" → saved "A meeting": the card has no chip. |
| 6 | Recovery reminder fires generic; tap opens Recovery; opening skips today | **Fail** (time change); the rest passes | **Failure:** Settings › Reminders → Recovery time 9:00 pm → 10:00 am. The row read "Recovery time, 10:00 am", but `dumpsys alarm` still had 27 `app.selfjournal` alarms at 21:00 and none at 10:00, unchanged after 5 s more. Cause: ids are `recovery.<day>` (`reminders.ts`, `planRecoveryReminders`), which don't encode the time, and `applyPlan` keeps any id already scheduled, so only days not yet scheduled get the new time. Turning the Recovery switch off and on moved all 27 to 10:00 (workaround used for the rest of this check). **Rest:** Home, then the clock set to Wed Dec 2 09:57 without opening the app. At 10:02 (inexact window) `dumpsys notification` shows tag `recovery.2026-12-02`, channel `reminders`, `vis=PRIVATE`, title "SelfJournal", text "A gentle nudge from SelfJournal." Tapping it in the shade (the newest of three SelfJournal rows; afterwards only the two `habits.2026-12-02.*` tags remained) → PIN pad → 2468 → the Recovery tab. Then, app in the background, the clock set to Thu Dec 3 09:50: `recovery` alarms included 2026-12-03 10:00; after opening the app on the Recovery tab, Dec 3 10:00 was gone and Dec 4 10:00 remained. |
| 7 | Three habits at 09:00 share one alarm | Pass | Clock at Dec 3 08:00. Made "Drink a glass of water", "Read a few pages" and "Stretch" (daily) each with a 9:00 am reminder. One alarm per day at 09:00 (Dec 3 `16f0053`, Dec 4 `86a245`, …; 28 in all, Dec 3–30). Ticking Water, then Read: today's 09:00 alarm `16f0053` still there (140 alarms). Ticking Stretch (all three done): it's gone (139); every other alarm unchanged. |
| 8 | Recovery off/on; Journal off | Pass | Recovery off: tab bar Journal / Habits / Me; type picker ends at Habit win (no Recovery note / Slip reflection); the 27 `10:00` Recovery alarms gone, Habits and Journal alarms unchanged; Settings › Reminders lists only Journal. Back on: the Recovery tab, both types, Reminders' Recovery row (10:00 am) and the 27 alarms return. Journal off: tab bar Habits / Recovery / Me; Reminders lists only Recovery; the Alcohol page has no "From your journal" section and no "Write a recovery note" (no "write" or "journal" text in the dump); logging a slip shows "Recovery isn't a straight line. You're still on your way." with **Done** only. Journal back on: its 20:00 alarm returns. |
| 9 | Need support? | Pass | Tap → `ActivityTaskManager: START u0 {act=android.intent.action.VIEW dat=https://www.google.com/... cmp=com.android.chrome/...IntentDispatcher} from uid 10232 (app.selfjournal)`. After Chrome's first-run screens its address bar reads `google.com/search?q=support+helpline+near+me&…`. |
| 10 | Lock with the slip sheet open | Pass | Slip sheet open on "Which day?", Home, waited 36 s, relaunched with `monkey`. `uiautomator dump --compressed` shows only the PIN pad ("Welcome back", "Enter your PIN to open your journal.", digits, Unlock, Forgot PIN?) plus the dev-client Tools button. A plain dump still contains "Which day?" / "Log it" under it, as expected. After unlocking the sheet is still open. |
| 11 | DB encrypted | Pass | `adb exec-out run-as app.selfjournal head -c 16 files/SQLite/selfjournal.db \| xxd` → `83b3 b109 c429 f8d5 94e5 6b28 98a2 0483`, not "SQLite format 3". |
| 12 | Soft keyboard on the form | **Fail** (amount field) | Gboard normally runs in hardware-keyboard mode here (zero-height IME). With `show_ime_with_hard_keyboard 1` and Gboard restarted, the full keyboard came up: IME inset `[0,1517][1080,2400]`. Name field (y 330–456) stays visible above it. **Failure:** on a new behaviour with one win, tapping the amount field (y 1833–1959) focuses it (`focused="true"`, `inputType=0x202002`: number class with the decimal flag, so the numeric keypad) but the form doesn't scroll: the field stays at 1833–1959, under the keyboard, and the Save bar (2169–2295) is under it too. Reproduced twice. Scrolling by hand brings the field above the keyboard. The activity is `adjustResize`, but on API 35+ edge-to-edge the window isn't resized, so the screen has to handle the IME inset itself. The "Words after it" field sits lower and was not checked separately. Probably app-wide, not Recovery-only (Plan 3's F could not be tested). |

Other things seen on device:
- The form's start date reads "Mon, 19 Oct" (locale order from the date dialog's formatting) while cards and the page read "Oct 19" (`shortDate`, English month names). Already in Plan 3's deferred list ("one date helper module").
- Back from the new-behaviour form leaves without asking, and what was typed is lost.
- The jump to Dec 2 fired that day's 08:30 and 08:40 Habits reminders at once; expected for a clock change.
- After the clock was set back from Dec 3 to Dec 1, a slip logged on "today" (Dec 3) showed as a future day in Fix a logged slip. Clock-change artefact; it was removed.

Test data left on the emulator: Alcohol (Oct 19, slip on Nov 25, Recovery reminder at 10:00 am), its two linked entries and one unlinked Recovery note, and three new habits (Water, Read, Stretch) at 9:00 am.

## Decisions made in the plan

| # | Decision |
|---|---|
| D1 | Core moves: `Sheet` → `src/core/ui/sheet.tsx`; new `PillButton` in `src/core/ui/pill-button.tsx`; `EmojiSheet`/`rememberEmoji`/`NOT_EMOJI_LINE` → `src/core/ui/emoji-sheet.tsx` (shortcuts become a prop); `lastEmoji` → `src/core/emoji.ts`; `date-dialog.ts` → `src/core/ui/date-dialog.ts`; `shortDate`/`MONTH_NAMES` → `src/core/days/format.ts`; `pickIndex` → `src/core/messages/pick.ts`. Habits imports them. |
| D2 | `PluginDefinition.reminder?: ReminderContribution`. A core Reminders screen lists the enabled plugins' contributions. The setting keys stay `reminder.enabled`/`reminder.time` in each plugin's scoped settings, so Journal's existing setting carries over. |
| D3 | The diff part of Habits' sync moves to core as `applyPlan(n, prefix, items, content)`; Habits and Recovery both call it. |
| D4 | Journal's type picker pushes a `startRoute` with `{ day, typeId }` (was `{ day }`), so one `/recovery/pick` route serves both Recovery entry types. Habits ignores `typeId`. |
| D5 | Win maths: sum `amount × clean days` per rate segment, then divide by 7 once for weekly wins, so 7 days of 100/week is exactly 100. Display rounding: money to nearest whole, counts down to whole, time down to whole minutes. |
| D6 | Clean-day and milestone catch-up runs on `activate` and whenever the app comes to the foreground (`AppState` "active"), from the plugin's `activate`. |
| D7 | Milestone **events** (`ms.emitted.<id>`) and milestone **sheets** (`ms.shown.<id>`) are tracked separately: events fire for every milestone reached on/after `createdOn`; the sheet only within its 7-day window. |

## Decisions made during the build (check these)

| # | Decision | Why | If wrong |
|---|---|---|---|
| R-A | Task 7 created `src/plugins/recovery/reminders.ts` with only `RECOVERY_REMINDER_DEFAULTS = { enabled: true, hour: 21, minute: 0 }`; Task 9 extended it. | Task 7 needed the default to decide whether to ask for permission. | None. |
| R-B | Recovery's link tests emit `journal.entryCreated`/`journal.entryDeleted` through the host bus with hand-built payloads instead of importing Journal's service; the label test asserts `entryLink.labelChanged` is emitted. | Plugins (and their tests) never import another plugin. | Journal's real payload could drift; covered by Journal's own tests and device checks #4/#5. |
| R-C | Plan 3 practice carried over: typed routes regenerated by starting Metro briefly on 8082; no commit trailers; ESLint not configured, so no lint step. | Local setup. | "Set up ESLint" stays deferred. |
| R-D | Core `EmojiSheet` takes the caller's scoped `settings: AppSettings` for recents (Habits passes its plugin settings, Recovery its own) instead of an unscoped `emoji.recent` app key. | Keeps existing users' recents and the plugin-scoped settings convention. | None. |
| R-E | Task 7's form calls `askOnce` after the first create but didn't sync reminders; Task 9 added the sync after `askOnce`. | Core `askOnce` no longer syncs (Task 3) and Task 9 owns the reminder. | None; Task 9 did it. |
| R-F | Linked rows show date + type (spec §7): migration `recovery:002` (nullable `type_id`), `indexLink` stores the event's `typeId`, the page names the type from the host's registered entry types, date only for rows with no type. | The spec is binding and `journal.entryCreated` already carries `typeId`. | One small migration. Checked on device (#4, #5). |
| R-G | Kept `/recovery/pick?typeId=` (plan D4) over the spec's `?type=`. | Internal param name, no visible effect, matches core `NewEntryParams`. | None. |
| R-H | "Write about it" passes no `prompt`. | The slip sheet's lines are supportive statements, not questions; the slip type's own fields are the prompts. | One param. |

## Deferred findings

*(Placeholder: the controller fills this in after the final whole-branch review.)*

## Must do at the start of Plan 5 (Gamification)

- Award at most once. `habit.completed` can repeat for the same `(habitId, day)` and `habit.weeklyGoalReached` for the same `(habitId, weekStart)` after an untick and re-tick (Plan 3 M-7). `recovery.cleanDay` is re-emitted for a day after `recovery.slipRemoved` when that day was already processed. Key awards on those tuples (`(behaviourId, day)` for clean days) and never take XP or stats away, including on `recovery.slip`.
- Achievements for Recovery milestones should listen to `recovery.milestone` `{ behaviourId, days }`: it fires once per milestone reached on or after the behaviour was added (D7), never for milestones before `createdOn`, independent of whether the milestone sheet was shown.
- Contribute XP rules through the plugin definitions and the bus only; Gamification must not import Habits or Recovery.
