# Plan 4: Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working Recovery plugin. Track behaviours you're stepping away from (from starters or your own), see "In recovery since … · N days" and up to three wins that add up on every day without a slip, log a slip calmly for any day (and undo a mistaken one), get gentle milestone moments, write linked Recovery notes and Slip reflections, and get one generic reminder only on days you haven't looked. Habits' alarms merge into one per time slot.

**Architecture:**
- **Core first:** the Habits UI pieces Recovery needs move to core (sheet, pill button, emoji sheet, date-dialog helpers, `shortDate`, the no-repeat picker), and reminder settings become a `PluginDefinition` contribution shown on a core Reminders screen.
- **Recovery** owns its tables (`recovery:001`), a `RecoveryService` (repo + events after commit + link index + clean-day catch-up), pure modules (win totals, formatting, milestones, messages, reminder planning) and screens under `src/plugins/recovery/`.
- **Totals are computed on read** (design §5, approach A): nothing accumulates in storage.

**Tech Stack:** The existing stack plus `expo-localization` (via `npx expo install`, for the currency symbol). Also used: `expo-notifications`, `@expo/ui/jetpack-compose` date/time picker dialogs, `react-native-reanimated`, `expo-linking`.

**Spec:** `docs/superpowers/specs/2026-12-01-recovery-design.md` (approved; every § below refers to it). Parent: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` §4, §8, §9, §11.4. Plan 3 handoff: `docs/superpowers/plans/2026-11-13-plan-03-outcome.md` ("Must do at the start of Plan 4", "Deferred findings").

## Decisions in this plan (check these)

| # | Decision | Alternative |
|---|---|---|
| D1 | Core moves: `Sheet` → `src/core/ui/sheet.tsx`; new `PillButton` in `src/core/ui/pill-button.tsx`; `EmojiSheet`/`rememberEmoji`/`NOT_EMOJI_LINE` → `src/core/ui/emoji-sheet.tsx` (shortcuts become a prop); `lastEmoji` → `src/core/emoji.ts`; `date-dialog.ts` → `src/core/ui/date-dialog.ts`; `shortDate`/`MONTH_NAMES` → `src/core/days/format.ts`; `pickIndex` → `src/core/messages/pick.ts`. Habits imports them. | Copy them into Recovery (drift; breaks the no-cross-import rule if imported). |
| D2 | `PluginDefinition.reminder?: ReminderContribution`. A core Reminders screen lists the enabled plugins' contributions. The setting keys stay `reminder.enabled`/`reminder.time` in each plugin's scoped settings, so Journal's existing setting carries over. | A Recovery-only settings screen (two places to look for reminders). |
| D3 | The diff part of Habits' sync moves to core as `applyPlan(n, prefix, items, content)`; Habits and Recovery both call it. | Recovery repeats the diff loop. |
| D4 | Journal's type picker pushes a `startRoute` with `{ day, typeId }` (was `{ day }`), so one `/recovery/pick` route serves both Recovery entry types. Habits ignores `typeId`. | Two picker routes. |
| D5 | Win maths: sum `amount × clean days` per rate segment, then divide by 7 once for weekly wins, so 7 days of 100/week is exactly 100. Display rounding: money to nearest whole, counts down to whole, time down to whole minutes. | Divide per day (float drift: 99.99 shows as 99). |
| D6 | Clean-day and milestone catch-up runs on `activate` and whenever the app comes to the foreground (`AppState` "active"), from the plugin's `activate`. | Only on app start (a warm process never catches up). |
| D7 | Milestone **events** (`ms.emitted.<id>`) and milestone **sheets** (`ms.shown.<id>`) are tracked separately: events fire for every milestone reached on/after `createdOn`; the sheet only within its 7-day window. | One flag for both (a skipped sheet would also skip the event Plan 5 needs). |

## Global Constraints

- Android first; no web; no `.web.tsx`. Local-only, SQLCipher DB. **The app makes no network calls**; "Need support?" only hands `https://www.google.com/search?q=support+helpline+near+me` to the browser on tap (§10).
- Colours, spacing, radii, fonts only from `src/theme/tokens.ts` (green `positive`, blue `accent`, `tints.*`, `scrim`). No colour literals. No red; gentle notes use `textMuted`/`caution`.
- No streaks, no current streak, **no clean-day count, slip count, slip calendar or "days since last slip" shown anywhere** (§2). A slip never changes the since date, the day count or a milestone.
- Copy: calm, warm, varied; no exclamation marks in questions; no guilt; never "missed", "streak", "start again", "you slipped" (§9).
- Notifications: title exactly `SelfJournal`, body exactly `A gentle nudge from SelfJournal.`; never name a behaviour; Recovery's carry `data.url` `/recovery`.
- Plugins never import another plugin's internals; shared code lives in `src/core/`. Recovery must not import from `src/plugins/habits` or `src/plugins/journal` (tests included, except the host + `ALL_PLUGINS` harness).
- Inside `db.transaction(async tx => …)` use only `tx`; emit events only after commit.
- No RN `Modal`/`Alert`: sheets are in-tree (`@/core/ui/sheet`); date/time picker dialogs close when `useAppLock().locked` turns true.
- Turning a plugin off keeps its data; its migrations still run; only activation stops.
- Migration ids `<owner>:NNN`; never edit an applied one (`recovery:001` is new).
- After adding a route file, start Metro once on port **8082** to regenerate `.expo/types/router.d.ts`, then run `tsc`.
- Load the relevant installed skills before UI work (`expo:expo-router`, `expo:expo-ui`, `expo:expo-native-ui`, `expo:expo-design-system`, `expo:expo-animation`) and `superpowers:test-driven-development`. Check Expo APIs against the SDK 58 docs, never from memory.
- Commit messages: plain conventional commits, **no trailers**.
- File names kebab-case; tests colocated as `*.test.ts(x)`. Jest runs in `Europe/London` (`jest-global-setup.js`).

## Review Focus

1. **Midnight with the app open.** The tab's day count, today's share of each win, and "opened today" for the reminder all move to the new day on resume/focus (`useToday`). Test: Task 6 (tab re-renders "2 days" after the injected day advances).
2. **Moving the start date past existing slips.** Slips before the new start are ignored in totals and can't be picked; moving it back earlier brings them back; the day count follows the new date. Test: Task 4 (`winTotal` ignores slips before `startedOn`), Task 5 (`update` with a later start keeps slip rows, totals exclude them).
3. **Weekly amounts and rounding.** 7 days of 100/week shows "₹100", not "₹99"; a slip on a weekly win takes 100/7 off; a rate edit mid-week keeps the earlier days at the old rate. Test: Task 4.
4. **The app locks while the slip sheet's or form's date dialog is open.** The dialog closes; nothing renders above the lock overlay; the form's text survives. Test: Task 7 (start-date dialog closes on `locked`; typed name kept), Task 8 (slip sheet's dialog closes on `locked`).
5. **Long absences and plugin/archive gaps.** Opening the app after 400 days emits each clean day once, in order, without blocking the first render; archived days are skipped; days while Recovery was off are emitted on re-enable. Test: Task 5 (catch-up over 400 days emits 400 `cleanDay` with no duplicates on a second call; unarchive skips; disable→enable emits the gap).

---

## File Structure

```
src/
  core/
    ui/sheet.tsx (+test, moved)  ui/pill-button.tsx (+test)  ui/emoji-sheet.tsx (+test, moved)  ui/date-dialog.ts (moved)
    emoji.ts (+test, moved)  messages/pick.ts (+test, moved)  days/format.ts (+test)  locale.ts (+test)
    notifications/apply-plan.ts (+test)  notifications/reminder-setting.ts (+test)
    plugins/types.ts                     # + ReminderContribution, PluginDefinition.reminder
  screens/settings/reminders-screen.tsx (+test)   # core Reminders screen (replaces Journal's)
  plugins/habits/                        # imports the core pieces; reminders.ts merges slots, uses applyPlan
  plugins/journal/                       # reminder becomes a contribution; type picker passes typeId
  plugins/recovery/
    index.ts (+test)                     # definition, migration, events, activate (links, catch-up, reminders)
    types.ts  starters.ts  wins.ts (+test)  format.ts (+test)  milestones.ts (+test)  messages.ts (+test)
    recovery-service.ts (+test)  use-recovery.ts  reminders.ts (+test)  entry-types.ts
    screens/ recovery-tab-screen  behaviour-card  milestone-sheet  support-link  archived-screen
             behaviour-form-screen  starter-picker  wins-editor  behaviour-screen  slip-sheet  fix-slips-sheet
             pick-screen (+tests)
  app/
    (tabs)/recovery.tsx  recovery/new.tsx  recovery/[id]/index.tsx  recovery/[id]/edit.tsx
    recovery/archived.tsx  recovery/pick.tsx  settings/reminders.tsx  _layout.tsx (+ recovery routes)
```

---

### Task 1: Lift the shared UI pieces to core

**Files:**
- Create (moved with `git mv`, tests too): `src/core/ui/sheet.tsx`, `src/core/ui/emoji-sheet.tsx`, `src/core/ui/date-dialog.ts`, `src/core/emoji.ts`, `src/core/messages/pick.ts`; new `src/core/ui/pill-button.tsx` (+test), `src/core/days/format.ts` (+test)
- Modify: every importer in `src/plugins/habits/**`; replace the action-pill copies in `tick-sheet.tsx`, `starting-sheet.tsx`, `day-sheet.tsx`, `pause-sheet.tsx`, `habit-screen.tsx`, `win-picker-screen.tsx`, `emoji-sheet.tsx` and the form's Save with `PillButton`; Habits screens that host a sheet apply `sheetBehindProps` to their content.

**Interfaces:**
- Produces:
  - `Sheet` (same props as today) and `sheetBehindProps(open: boolean): { importantForAccessibility: "no-hide-descendants" | "auto" }` in `@/core/ui/sheet`.
  - `PillButton({ label, onPress, variant = "filled", icon, disabled, accessibilityLabel }: { label: string; onPress: () => void; variant?: "filled" | "outline" | "quiet"; icon?: string; disabled?: boolean; accessibilityLabel?: string })`: filled = `accent` background + `accentText`; outline = `border` outline + `text`; quiet = text only in `textMuted`. `radius.pill`, `space` tokens, min height 44.
  - `EmojiSheet({ visible, value, shortcuts, onDone, onClose })` (`shortcuts: readonly string[]` replaces the hard-coded `STARTER_EMOJI`, which stays in Habits), `rememberEmoji(settings, emoji)`, `NOT_EMOJI_LINE` in `@/core/ui/emoji-sheet`.
  - `lastEmoji(text: string): string | null` in `@/core/emoji`.
  - `utcMidnight`, `dayFromDialog`, `localNoon` in `@/core/ui/date-dialog` (unchanged signatures).
  - `MONTH_NAMES`, `shortDate(day: DayKey, today: DayKey): string` ("Oct 19", or "Oct 19, 2025" in another year) in `@/core/days/format`.
  - `pickIndex(poolSize, last, random)` in `@/core/messages/pick` (unchanged).

- [ ] **Step 1: Move the files with `git mv`** and fix imports. Run `npm test && npx tsc --noEmit`. Expected: the same 405 tests pass.
- [ ] **Step 2: Write the failing tests.**
  - `pill-button.test.tsx`: `variant="filled"` has `backgroundColor === colors.accent`; `disabled` → pressing doesn't call `onPress` and `accessibilityState.disabled` is true; `accessibilityRole` is `"button"`.
  - `sheet.test.tsx` (moved) + `sheetBehindProps(true).importantForAccessibility === "no-hide-descendants"`, `(false)` → `"auto"`.
  - `habits-tab-screen.test.tsx`: with the tick sheet open, the list container has `importantForAccessibility="no-hide-descendants"`; closed → `"auto"`.
  - `format.test.ts`: `shortDate("2026-10-19", "2026-12-01") === "Oct 19"`; `shortDate("2025-10-19", "2026-12-01") === "Oct 19, 2025"`.
- [ ] **Step 3: Run them to see them fail.** Run: `npx jest src/core/ui src/core/days/format src/plugins/habits/screens/habits-tab` (expected: FAIL).
- [ ] **Step 4: Implement**, then swap the Habits pill copies for `PillButton` with no visible change (same colours, same labels).
- [ ] **Step 5: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 6: Commit** `git commit -m "refactor(core): lift sheet, pill button, emoji sheet, date helpers and the line picker to core"`

---

### Task 2: Habits reminders, one alarm per time slot

**Files:**
- Create: `src/core/notifications/apply-plan.ts`, `apply-plan.test.ts`
- Modify: `src/plugins/habits/reminders.ts`, `reminders.test.ts`, `src/plugins/habits/index.test.ts` (ids)

**Interfaces:**
- Produces:
  - `applyPlan(n: Notifier, prefix: string, items: readonly { id: string; at: Date }[], content: NotificationContent): Promise<void>`: reads `n.scheduledIds(prefix)` once, cancels ids not in `items` first, then `scheduleManyAt` the missing ones (skipped when none). This is the body of today's `runSync` diff.
  - `planReminders(...)` (same input): ids become `` `habits.${day}.${HHMM}` ``. A slot is planned when **any** active, planned, unpaused habit has that time that day and, for today, isn't done; the result holds each slot once, sorted, capped at 400.

- [ ] **Step 1: Write the failing tests.**
  - `apply-plan.test.ts`: scheduled `{a, b}`, plan `{b, c}` → `cancel("a")` then one `scheduleManyAt([c])`; same plan → only `scheduledIds` is called.
  - `reminders.test.ts` (now 2026-11-13 Fri 07:00): two daily habits both at 09:00 → one `habits.2026-11-13.0900` and 28 ids in all; one of them done today → today's slot stays; both done → no today slot; a third habit at 18:00 → 56 ids; scheduled old-format `habits.h1.2026-11-13.0900` is cancelled by a sync.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/core/notifications/apply-plan src/plugins/habits/reminders` (expected: FAIL).
- [ ] **Step 3: Implement.** `runSync` keeps its queue and permission check and calls `applyPlan(n, "habits.", items, HABIT_REMINDER_CONTENT)`.
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(habits): one reminder alarm per time slot"`

---

### Task 3: Reminder settings as a plugin contribution

**Files:**
- Create: `src/core/notifications/reminder-setting.ts` (+test), `src/screens/settings/reminders-screen.tsx` (+test, adapted from Journal's screen and its test)
- Delete: `src/plugins/journal/screens/reminder-settings-screen.tsx` (+test)
- Modify: `src/core/plugins/types.ts`, `src/plugins/journal/reminder.ts` (+test), `src/plugins/journal/index.ts`, `src/app/settings/reminders.tsx`, `src/app/settings/index.tsx`, Journal's day screen import of `askOnce`, `CONTRIBUTING.md` (the contribution)

**Interfaces:**
- Produces:
  - `ReminderSetting = { enabled: boolean; hour: number; minute: number }`; `readReminderSetting(settings: AppSettings, defaults: ReminderSetting): Promise<ReminderSetting>`; `writeReminderSetting(settings, r): Promise<void>` (keys `reminder.enabled` "1"/"0" and `reminder.time` "HH:MM", as Journal stores them today); `askOnce(settings, n, runPrompt): Promise<void>` (moved from Journal, key `reminder.asked`).
  - In `@/core/plugins/types`: `interface ReminderContribution { title: string; note: string; defaults: ReminderSetting; sync(ctx: PluginContext): Promise<void> }` and `PluginDefinition.reminder?: ReminderContribution`.
  - `RemindersScreen({ notifier = expoNotifier })`: one section per enabled plugin with a `reminder`, in tab order: title, note, a switch, the time (opens `TimePickerDialog`, closed when `locked`), the calm `DENIED_NOTE` + "Open phone settings" when permission is denied. A change writes the setting then calls the plugin's `sync(ctx)`; returning to the app (`AppState` active) refreshes permission and calls every `sync`.
  - Journal: `reminder: { title: "Journal", note: "A gentle nudge to check in each day", defaults: { enabled: true, hour: 20, minute: 0 }, sync: (ctx) => syncReminder(ctx.settings, expoNotifier).then(() => undefined) }`.
  - Settings index: the Reminders row shows when any enabled plugin has `reminder`; its note becomes "Gentle nudges to come back".

- [ ] **Step 1: Write the failing tests.**
  - `reminder-setting.test.ts`: no stored value → `defaults`; `writeReminderSetting({enabled:false,hour:7,minute:5})` stores `"0"` and `"07:05"` and reads back equal; a malformed time falls back to the default time.
  - `reminders-screen.test.tsx`: with Journal on, one "Journal" section; turning it off calls Journal's `sync`; with Journal off and no other contributor, nothing is listed; the time dialog is gone after `locked` turns true; denied permission shows `DENIED_NOTE`.
  - Settings index: Journal off and Recovery not yet contributing → no Reminders row.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/core/notifications/reminder-setting src/screens/settings` (expected: FAIL).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(core): reminder settings as a plugin contribution on one Reminders screen"`

---

### Task 4: Recovery types and pure logic

**Files:**
- Create: `src/plugins/recovery/types.ts`, `wins.ts` (+test), `format.ts` (+test), `milestones.ts` (+test), `messages.ts` (+test), `starters.ts`, `src/core/locale.ts` (+test), `__mocks__/expo-localization.ts` if jest-expo has none
- Install: `npx expo install expo-localization` (check its SDK 58 `getLocales()` fields for the currency symbol/code)

**Interfaces:**
- Produces (`types.ts`):
  - `type WinKind = "money" | "time" | "count"`; `type WinPer = "day" | "week"`; `type TimeUnit = "hours" | "minutes"`.
  - `interface WinRate { effectiveFrom: DayKey | null /* null = from the start date */; amount: number }`.
  - `interface Win { id: string; position: number; kind: WinKind; unit: string; object: string; per: WinPer; rates: WinRate[] }` (for time, `unit` is a `TimeUnit`).
  - `type History = { kind: "length"; years: number; months: number } | { kind: "always" } | null`.
  - `interface Behaviour { id: string; name: string; emoji: string; startedOn: DayKey; history: History; createdOn: DayKey; cleanEmittedThrough: DayKey | null; archivedAt: number | null; position: number; wins: Win[] }`.
  - `interface WinInput { id?: string; kind: WinKind; unit: string; object: string; per: WinPer; amount: number }`; `interface BehaviourInput { name: string; emoji: string; startedOn: DayKey; history: History; wins: WinInput[] }`.
- Produces (logic):
  - `dayCount(startedOn: DayKey, today: DayKey): number` = `daysBetween + 1`.
  - `winTotal(win: Win, startedOn: DayKey, slips: ReadonlySet<DayKey>, today: DayKey): number` (D5): for each rate segment from `max(effectiveFrom ?? startedOn, startedOn)` to the day before the next segment (or `today`), add `amount × (days in segment − slips in segment)`; divide the sum by 7 once for `per === "week"`.
  - `cleanDaysToEmit(b: Behaviour, slips: ReadonlySet<DayKey>, today: DayKey): DayKey[]`: days from `max(createdOn, startedOn, cleanEmittedThrough + 1)` through yesterday, minus slips, ascending.
  - `formatWin(kind: WinKind, total: number, unit: string, object: string): string`: money → `` `${unit}${grouped(Math.round(total))} ${object}` `` ("₹4,300 saved"); time → minutes rolled into "3 days 14 hours" / "5 hours 20 minutes" / "45 minutes" (singulars "1 day", "1 hour", "1 minute"; zero parts omitted; "0 minutes" when nothing) then `` ` ${object}` ``; count → `` `${Math.floor(total)} ${unit} ${object}` `` with empty parts not doubling spaces.
  - `formatDayCount(n: number): string` → "1 day" / "44 days".
  - `currencySymbol(): string` in `@/core/locale` (from `expo-localization`, fallback `""`).
  - `MILESTONES`: `7d`, `30d`, `90d` (count reaches 7/30/90 → `startedOn + 6/29/89`), `6m` (`addMonths(startedOn, 6)`), `<n>y` (`addMonths(startedOn, 12n)`).
  - `reachedMilestones(startedOn, today): { key: string; day: DayKey; days: number }[]` (ascending; `days` = `dayCount` on that day); `dueMilestoneSheet(b: Behaviour, today: DayKey, shown: ReadonlySet<string>): Milestone | null`: the latest reached milestone with `day >= b.createdOn`, `daysBetween(day, today) <= 7`, not in `shown`.
  - `messages.ts`: `type Pool = "slip" | "milestone"`; `nextLine(pool, vars: { since: string; label?: string }, settings, random = Math.random): Promise<string>` using `pickIndex`, key `msg.last.<pool>`. At least 5 slip lines and 4 milestone lines, following §9 (e.g. "Thanks for being honest with yourself. Your wins are still here.", "One day doesn't undo the others.", `` `Still in recovery since ${since}.` ``; milestone `` `${label} since ${since}. That's yours.` ``). `milestoneLabel(key)` → "One week", "30 days", "90 days", "Six months", "One year", "2 years"….
  - `STARTERS` (§4 table): `{ name, emoji, wins: Omit<WinInput, "amount">[] }[]`, money unit filled at use time from `currencySymbol()`.

- [ ] **Step 1: Write the failing tests** (today `2026-12-01`, start `2026-11-01`):
  - `dayCount("2026-12-01","2026-12-01") === 1`; `dayCount("2026-11-01","2026-12-01") === 31`.
  - Daily 100 from the start, no slips → `3100`; one slip on `2026-11-10` → `3000`; the same slip twice in the set → still `3000`; a slip on `2026-10-30` (before the start) → `3100`.
  - Weekly 100 over exactly 7 days (start `2026-11-25`) → exactly `100`; with one slip → `600/7`.
  - Rates `[{null, 100}, {"2026-11-21", 200}]` → `20×100 + 11×200 = 4200`; moving `startedOn` to `2026-11-15` → `6×100 + 11×200 = 2800`.
  - `cleanDaysToEmit`: `createdOn 2026-11-28`, start `2026-11-01`, no marker → `["2026-11-28","2026-11-29","2026-11-30"]`; marker `2026-11-29` → `["2026-11-30"]`; slip on `2026-11-30` → `[]`.
  - `formatWin("money", 4300.4, "₹", "saved") === "₹4,300 saved"`; `formatWin("time", 86, "hours", "of time back") === "3 days 14 hours of time back"`; `formatWin("time", 0.75, "hours", "of time back") === "45 minutes of time back"`; `formatWin("count", 14.9, "nails", "not bitten") === "14 nails not bitten"`.
  - Milestones (start `2026-01-31`): `7d` on `2026-02-06`, `30d` on `2026-03-01`, `6m` on `2026-07-31`, `1y` on `2027-01-31`; `dueMilestoneSheet` on `2026-03-05` → `30d`; on `2026-03-09` → null (8 days later); with `createdOn 2026-03-02` → null.
  - Messages: never the same line twice in a row; no line contains "!" , "streak", "missed", "start again".
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/recovery src/core/locale` (expected: FAIL).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.** Same command (expected: PASS).
- [ ] **Step 5: Commit** `git commit -m "feat(recovery): win totals, formatting, milestones, messages and starters"`

---

### Task 5: Recovery data, service, events and link index

**Files:**
- Create: `src/plugins/recovery/recovery-service.ts` (+test), `use-recovery.ts`
- Modify: `src/plugins/recovery/index.ts` (migration, `AppEvents`, activate)

**Interfaces:**
- Consumes: Task 4 types, `winTotal`, `cleanDaysToEmit`, `reachedMilestones`.
- Produces:
  - Migration `recovery:001`: the §16 tables (`recovery_behaviours`, `recovery_wins`, `recovery_win_rates`, `recovery_slips`, `recovery_entry_links` with `created_at`), with indexes on `(behaviour_id, …)`. History stored as `history_years`, `history_months`, `history_always`.
  - Events (augment `AppEvents` in `index.ts`): `recovery.created { behaviourId }`, `recovery.cleanDay { behaviourId, day }`, `recovery.slip { behaviourId, day }`, `recovery.slipRemoved { behaviourId, day }`, `recovery.milestone { behaviourId, days }`.
  - `class RecoveryInvalidError extends Error`.
  - `createRecoveryService(ctx, deps?: { now?: () => number; randomId?: () => string; today?: () => DayKey }): RecoveryService` and `getRecoveryService(ctx)` (one per ctx), with:
    - `list(opts?: { includeArchived?: boolean }): Promise<Behaviour[]>`, `get(id): Promise<Behaviour | null>`;
    - `create(input): Promise<Behaviour>`: validates (name 1–40 after trim, one emoji via `lastEmoji`, `startedOn <= today`, ≤ 3 wins, each `amount > 0`); `createdOn = today`; each win's first rate `effectiveFrom: null`; emits `recovery.created`;
    - `update(id, input): Promise<Behaviour>`: same validation; a win whose amount changed gets a rate `effectiveFrom = today` (replacing one already set today); a new win gets `effectiveFrom: null`; a win missing from the input is deleted with its rates; rename or new emoji emits `entryLink.labelChanged`;
    - `setArchived(id, archived)`: unarchive sets `clean_emitted_through = yesterday`;
    - `remove(id)`: deletes the behaviour, wins, rates, slips, link rows and its `ms.*` settings; journal entries untouched;
    - `logSlip(id, day): Promise<{ added: boolean }>`: rejects a future day or one before `startedOn`; `INSERT OR IGNORE`; emits `recovery.slip` only when added;
    - `removeSlip(id, day)`: emits `recovery.slipRemoved`; if `createdOn <= day <= cleanEmittedThrough`, also `recovery.cleanDay`;
    - `slips(id): Promise<DayKey[]>` (descending);
    - `totals(b: Behaviour): Promise<{ winId: string; total: number }[]>` (computed with `winTotal`);
    - `catchUp(): Promise<void>`: for each non-archived behaviour, emits `cleanDay` for `cleanDaysToEmit` in order and advances `clean_emitted_through` (write the marker, then emit, per batch of up to 50 days); emits `recovery.milestone` for reached milestones with `day >= createdOn` not in `ms.emitted.<id>`;
    - `markOpened(day): Promise<void>` / `lastOpened(): Promise<DayKey | null>` (setting `opened.day`); `shownMilestones(id)` / `markMilestoneShown(id, key)` (setting `ms.shown.<id>`);
    - `linkedEntries(id): Promise<{ entryId: string; day: DayKey; createdAt: number }[]>` (newest first), `indexLink(e)` (first link with `pluginId "recovery"` to an existing behaviour), `dropLink(entryId)`;
    - `subscribe(listener): () => void` (notified after every write and after `markOpened`).
  - `index.ts` `activate`: link index from `journal.entryCreated`/`journal.entryDeleted`; `catchUp()` now and on every `AppState` "active" (D6); cleanup removes the `AppState` listener.
  - `useRecovery(): RecoveryService` and `useRecoveryVersion(): number` (bumps on `subscribe`), like Habits' hooks.

- [ ] **Step 1: Write the failing tests** in `recovery-service.test.ts` (host + `ALL_PLUGINS` on test services, injected `today` `2026-12-01`, real Journal service for link events):
  - create → `recovery.created`; a 41-char name, a future start, 4 wins, or `amount 0` → `RecoveryInvalidError`.
  - Update the amount today twice → one rate with `effectiveFrom "2026-12-01"` (the last amount); earlier totals unchanged.
  - `logSlip` twice for one day → second returns `{ added: false }`, one `recovery.slip`; a future day and a day before the start throw.
  - Review Focus 2: start `2026-11-01`, slip `2026-11-05`, update start to `2026-11-10` → the slip row is kept and `totals` excludes it; update back to `2026-11-01` → it counts again.
  - Review Focus 5: `createdOn 2025-10-27` (inject), marker null, `catchUp()` on `2026-12-01` → 400 `cleanDay` events in ascending order; a second `catchUp()` → none; archive then unarchive on `2026-12-05` → the next `catchUp()` on `2026-12-06` emits only `2026-12-05`; disable Recovery for 3 days then enable → the 3 days are emitted.
  - `removeSlip` on a processed day → `recovery.slipRemoved` then `recovery.cleanDay` for that day.
  - Milestone events: a behaviour created on its start date reaches `7d` → one `recovery.milestone { days: 7 }`; a backdated behaviour (start a year back) → no milestone events for milestones before `createdOn`.
  - Links: a Journal entry with a recovery link indexes it; deleting the entry drops it; deleting the behaviour keeps the journal entry; renaming emits `entryLink.labelChanged`.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/recovery/recovery-service` (expected: FAIL).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(recovery): data, service, clean-day catch-up, events and journal link index"`

---

### Task 6: The Recovery tab

**Files:**
- Create: `src/plugins/recovery/screens/recovery-tab-screen.tsx` (+test), `behaviour-card.tsx`, `milestone-sheet.tsx`, `support-link.tsx` (+test), `archived-screen.tsx` (+test); routes `src/app/recovery/archived.tsx`, and stub routes (rendering `Placeholder`) for `src/app/recovery/new.tsx`, `src/app/recovery/[id]/index.tsx`, `src/app/recovery/[id]/edit.tsx`, `src/app/recovery/pick.tsx` (replaced in Tasks 7–8)
- Modify: `src/app/(tabs)/recovery.tsx`, `src/app/_layout.tsx` (stack screens: "New", "", "Edit", "Archived", "Which one?")

**Interfaces:**
- Consumes: Task 5 service and hooks; Task 4 `dayCount`, `formatDayCount`, `formatWin`, `dueMilestoneSheet`, `nextLine("milestone")`; core `shortDate`, `Sheet`, `PillButton`, `useToday`.
- Produces:
  - `RecoveryTabScreen`: header "Recovery" with **New** (→ `/recovery/new`); one `BehaviourCard` per active behaviour; **Archived (n)** link when n > 0; `SupportLink` at the bottom. On focus and on each new `useToday` day it calls `svc.markOpened(today)` and shows `MilestoneSheet` for the first behaviour with a `dueMilestoneSheet` (then `markMilestoneShown`).
  - `BehaviourCard({ behaviour, totals, today })`: "🍷 Alcohol", `` `In recovery since ${shortDate(startedOn, today)} · ${formatDayCount(n)}` ``, one line per win via `formatWin`, and the milestone line (`` `${milestoneLabel} today.` ``) when today is a milestone day. Tapping opens `/recovery/<id>`.
  - Empty state: "Stepping away from something? You can track it here, at your own pace." and a **New** `PillButton`.
  - `SupportLink`: quiet text "Need support?" → `Linking.openURL("https://www.google.com/search?q=support+helpline+near+me")`.
  - `ArchivedScreen`: archived behaviours with **Unarchive** each.

- [ ] **Step 1: Write the failing tests.**
  - Tab: a behaviour started `2026-11-01` shows "In recovery since Nov 1 · 31 days" and "₹3,100 saved" (daily ₹100); no text matches `/clean|slip|streak|missed/i` anywhere on the tab; empty state copy and **New**; Review Focus 1: advancing the injected day re-renders "32 days" and calls `markOpened("2026-12-02")`.
  - Milestone: started `2026-11-25`, today `2026-12-01` (count 7) → the sheet shows a "One week" line once; reopening the tab doesn't show it again.
  - `support-link.test.tsx`: pressing calls `Linking.openURL` with exactly `https://www.google.com/search?q=support+helpline+near+me`.
  - Archived: unarchive moves it back to the tab.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/recovery/screens` (expected: FAIL).
- [ ] **Step 3: Implement** the screens and routes. Regenerate typed routes (Metro on 8082).
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(recovery): the Recovery tab with cards, milestones, archived list and the support link"`

---

### Task 7: Create and edit a behaviour

**Files:**
- Create: `src/plugins/recovery/screens/behaviour-form-screen.tsx` (+test), `starter-picker.tsx`, `wins-editor.tsx` (+test)
- Modify: `src/app/recovery/new.tsx`, `src/app/recovery/[id]/edit.tsx` (replace the stubs)

**Interfaces:**
- Consumes: Task 5 `create`/`update`/`get`; Task 4 `STARTERS`, `currencySymbol`; core `EmojiSheet` (shortcuts `["🌿","🚭","🍷","📱","💅","🍬","☕","🎲"]`), `DatePickerDialog` via `@/core/ui/date-dialog` helpers, `askOnce`, `readReminderSetting`, `InlineConfirm`, `PillButton`.
- Produces:
  - `BehaviourFormScreen({ id }: { id?: string })`: new → starter list first ("Start from scratch" + `STARTERS`), then the form; edit → the form filled in.
  - Form fields: Name (required; calm "Give it a name." in `textMuted` on Save when empty), Emoji (opens `EmojiSheet`), **In recovery since** (date row → `DatePickerDialog`, future days disabled, closed on `locked`), **Part of my life for** (None / years + months steppers / "As long as I can remember"), **Wins** (`WinsEditor`), **Save**.
  - `WinsEditor({ value, onChange })`: up to 3 rows; **Add a win** hidden at 3. Each row: kind chips (Money / Time / Count), amount (numeric keyboard, decimals for money and time), per (a day / a week), unit (money: prefilled `currencySymbol()`; time: Hours / Minutes chips; count: free text), object (prefilled "saved" / "of time back" / empty), and Remove (inline confirm on an existing win: "Remove this win? Its total goes too."). A live preview line uses `formatWin(kind, amount, unit, object)` ("Each day: ₹120 saved").
  - Save → `create` then `router.replace("/recovery/<id>")`; on the first behaviour ever, when the Recovery reminder is enabled, `askOnce(ctx.settings, expoNotifier, withSystemPrompt)`. Edit → `update` then `router.back()`.

- [ ] **Step 1: Write the failing tests.**
  - Picking "Nail biting" fills name, 💅 and a count win with object "not bitten" and empty amount.
  - Save with an empty name shows "Give it a name." and doesn't call `create`; a win with an empty amount shows "Add how much one day gives back." in `textMuted`.
  - Three wins → no **Add a win**.
  - Review Focus 4: with the start-date dialog open, `locked → true` removes it; the typed name is still there after `locked → false`.
  - Edit: changing a win's amount calls `update` with the new amount; earlier totals on the page are unchanged (service covered in Task 5).
  - Money's unit is prefilled from the mocked `currencySymbol()` ("₹").
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/recovery/screens/behaviour-form src/plugins/recovery/screens/wins-editor` (expected: FAIL).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(recovery): create and edit behaviours with starters, history and up to three wins"`

---

### Task 8: A behaviour's page, slips and the journal connection

**Files:**
- Create: `src/plugins/recovery/screens/behaviour-screen.tsx` (+test), `slip-sheet.tsx` (+test), `fix-slips-sheet.tsx`, `pick-screen.tsx` (+test)
- Modify: `src/app/recovery/[id]/index.tsx`, `src/app/recovery/pick.tsx` (replace stubs), `src/plugins/recovery/entry-types.ts` (`startRoute: "/recovery/pick"` on both types), `src/plugins/journal/screens/type-picker-screen.tsx` (push `startRoute` with `{ day, typeId }`, D4), `src/core/entry-types/types.ts` (doc comment on `startRoute`)

**Interfaces:**
- Consumes: Task 5 service; Task 4 `nextLine("slip")`, `formatWin`, `dayCount`; core `newEntryHref`, `Sheet`, `sheetBehindProps`, `PillButton`, `InlineConfirm`, `shortDate`; `useEnabledPlugins()` for Journal on/off.
- Produces:
  - `BehaviourScreen({ id })` (§7): header (emoji, name, "In recovery since … · N days"); history line ("Part of your life for about 10 years" / "…for as long as you can remember"; "about" when months ≠ 0 rounds to the nearest year, "about 8 months" under a year); wins; **Log a slip** (`PillButton` variant "outline"); **From your journal** (Journal on only: linked entries newest first, `shortDate` + type name, tap → `/journal/<entryId>`) and **Write a recovery note** (→ `newEntryHref({ typeId: "recovery.note", day: today, link, returnTo: "/recovery/<id>" })`); **Edit**, **Archive**, **Delete** (`InlineConfirm`: `` `Delete ${name}? Its wins and logged days go too. Journal entries about it stay in your journal.` `` / "Delete" / "Keep it" → `remove` → `router.back()`); **Fix a logged slip** quiet link only when slips exist; `SupportLink`. Calls `markOpened(today)` on focus.
  - `SlipSheet({ behaviour, visible, onClose })`: step 1 "Which day?" with **Today** and a date row (dialog from `startedOn` to today, closed on `locked`), **Log it** / **Cancel**; step 2: a `nextLine("slip")` line, or "That day is already logged." when `added` is false; with Journal on, "Want to write about it? Only if it helps." + **Write about it** (→ `newEntryHref({ typeId: "recovery.slip", day, link, returnTo: "/recovery/<id>" })`) / **Not now**; with Journal off, **Done**.
  - `FixSlipsSheet`: heading "Logged days", one row per slip (`shortDate`) with **Remove**. No count anywhere.
  - `PickScreen({ typeId, day })` (route `/recovery/pick?typeId=&day=`): "Which part of your recovery is this about?", active behaviours, then **Not about one in particular**; picking → `router.replace(newEntryHref({ typeId, day, link? }))`; no active behaviours → `router.replace` straight to the editor without a link.

- [ ] **Step 1: Write the failing tests.**
  - Page: shows since line, two wins, **Log a slip**; no text matches `/clean day|streak|missed/i`; **Fix a logged slip** hidden with no slips, shown with one; Journal off → no "From your journal", no "Write a recovery note".
  - Slip sheet: Today → `logSlip(id, today)`, then a slip line and **Write about it** pushes `/journal/edit` params with `typeId "recovery.slip"`, the link and `returnTo "/recovery/<id>"`; logging the same day again shows "That day is already logged."; Journal off → **Done** only; Review Focus 4: its dialog closes on `locked`.
  - Fix slips: **Remove** calls `removeSlip(id, day)`; the heading has no number.
  - Pick: lists active behaviours plus **Not about one in particular** (which replaces with params that have no `link`); with none, it replaces straight to the editor.
  - Type picker: a type with `startRoute` is pushed with `{ day, typeId }`.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/recovery/screens src/plugins/journal/screens` (expected: FAIL).
- [ ] **Step 3: Implement.** Regenerate typed routes (Metro on 8082).
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(recovery): behaviour page, calm slip logging, linked notes and the entry picker"`

---

### Task 9: The Recovery reminder

**Files:**
- Create: `src/plugins/recovery/reminders.ts` (+test)
- Modify: `src/plugins/recovery/index.ts` (`reminder` contribution; activate/deactivate sync), `src/plugins/recovery/index.test.ts`

**Interfaces:**
- Consumes: Task 3 `ReminderContribution`, `readReminderSetting`; Task 2 `applyPlan`; Task 5 `list`, `lastOpened`, `subscribe`.
- Produces:
  - `RECOVERY_REMINDER_CONTENT = { title: "SelfJournal", body: "A gentle nudge from SelfJournal.", data: { url: "/recovery" } }`.
  - `RECOVERY_REMINDER_DEFAULTS = { enabled: true, hour: 21, minute: 0 }`.
  - `planRecoveryReminders(i: { setting: ReminderSetting; hasActive: boolean; openedToday: boolean; now: Date; days?: number /* 28 */ }): { id: string; at: Date }[]`: nothing if disabled or no active behaviour; otherwise one per day for the next `days` days at the set time, id `` `recovery.${day}` ``, skipping today if `openedToday` or the time has passed.
  - `syncRecoveryReminders(svc, settings, n, now?)`: permission must be `granted`; serialized like Habits (a request during a run folds into one more run); calls `applyPlan(n, "recovery.", items, RECOVERY_REMINDER_CONTENT)`.
  - `index.ts`: `reminder: { title: "Recovery", note: "A gentle nudge on days you haven't looked in", defaults: RECOVERY_REMINDER_DEFAULTS, sync: (ctx) => syncRecoveryReminders(getRecoveryService(ctx), ctx.settings, expoNotifier) }`; `activate` syncs now and on every `svc.subscribe` change (which includes `markOpened`); cleanup cancels `"recovery."` through the same queue.

- [ ] **Step 1: Write the failing tests.**
  - `reminders.test.ts` (now `2026-12-01` 18:00): enabled, active, not opened → 28 ids, the first `recovery.2026-12-01` at 21:00; opened today → 27, starting `recovery.2026-12-02`; disabled → `[]`; no active behaviour → `[]`; now 22:00 → today skipped; content title/body exactly as above; permission `denied` → no notifier calls.
  - `index.test.ts`: enabling Recovery with one behaviour schedules; `markOpened(today)` cancels exactly `recovery.2026-12-01`; disabling cancels the `recovery.` prefix; the Reminders screen lists "Recovery" when Recovery is on.
- [ ] **Step 2: Run them to see them fail.** Run: `npx jest src/plugins/recovery/reminders src/plugins/recovery/index` (expected: FAIL).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests and the typecheck.** Run: `npm test && npx tsc --noEmit` (expected: pass).
- [ ] **Step 5: Commit** `git commit -m "feat(recovery): one gentle reminder on days Recovery wasn't opened"`

---

### Task 10: Docs and on-device verification

**Files:**
- Create: `docs/superpowers/plans/2026-12-01-plan-04-outcome.md`
- Modify: `CLAUDE.md` (folder map: `core/ui/*`, `core/emoji.ts`, `core/messages`, `core/days/format.ts`, `core/locale.ts`, `core/notifications/apply-plan.ts` + `reminder-setting.ts`, `screens/settings/reminders-screen.tsx`, `plugins/recovery/*`, recovery routes; notification copy line for Recovery), `CONTRIBUTING.md` (core UI pieces, `ReminderContribution`, `startRoute` gets `{ day, typeId }`), `docs/superpowers/plans/2026-11-12-roadmap.md` (Plan 3 ✅, Plan 4 ✅ line)

- [ ] **Step 1: Update the docs** listed above, terse, in their existing style.
- [ ] **Step 2: Full checks.** Run: `npm test && npx tsc --noEmit` (expected: all pass; record the counts).
- [ ] **Step 3: Device build.** `npx expo prebuild --clean` (expo-localization is new native code; revert any `ios.bundleIdentifier` added to app.json), then build and install on emulator-5554 with Metro on 8082. Emulator screen-lock PIN 0000; app PIN 2468.
- [ ] **Step 4: Device checks.** Record pass/fail with evidence in the outcome doc:
  1. Create "Alcohol" from its starter with ₹ 300 a week and 2 hours a day, start backdated to Oct 19: the card reads "In recovery since Oct 19 · N days" and both wins; the ₹ symbol comes from the device locale.
  2. Log a slip for a past day: each win drops by one day's share; since date and day count unchanged; no clean-day or slip count anywhere (`uiautomator dump` text search for "clean", "slip" outside the sheet and Fix link).
  3. Log the same day again → "That day is already logged."; **Fix a logged slip** → Remove restores the totals.
  4. Slip sheet → **Write about it** → save → back on the behaviour page; the entry is under "From your journal" and its card has the "🍷 Alcohol" chip.
  5. Journal's Add entry → Recovery note → "Which part of your recovery is this about?" → pick → the chip; "Not about one in particular" → no chip.
  6. Reminder: set Recovery's time ~3 minutes ahead in Settings › Reminders, background the app without opening Recovery that day: it fires as "SelfJournal" / "A gentle nudge from SelfJournal." and the tap opens Recovery; next, open Recovery before the time and confirm `dumpsys alarm` no longer has today's `recovery.` alarm.
  7. Habits with three habits at 09:00 → one 09:00 alarm per day (`dumpsys alarm`); ticking one leaves today's slot; ticking all three removes it.
  8. Recovery off: tab hidden, both Recovery types gone from the type picker, no `recovery.` alarms, Settings › Reminders lists only Journal; back on: all return. Journal off: no "Write…" offers, the slip sheet shows **Done** only, Reminders still lists Recovery.
  9. "Need support?" opens the browser on the Google search.
  10. Lock with the slip sheet open (background 35 s): `uiautomator dump --compressed` shows only the PIN pad.
  11. `head -c 16 files/SQLite/selfjournal.db | xxd` is not "SQLite format 3".
  12. Soft-keyboard check on the form (amount field with the numeric keyboard; name and object fields) on a device with a soft keyboard, if available; otherwise note it for the owner.
- [ ] **Step 5: Write the outcome doc**: status, test counts, device results, decisions D1–D7, build-time rulings, deferred findings (placeholder for the controller), and "Must do at the start of Plan 5" (at-most-once awards for `habit.completed`, `habit.weeklyGoalReached`, `recovery.cleanDay` re-emits after `slipRemoved`; milestone events for achievements).
- [ ] **Step 6: Commit** `git commit -m "docs: Plan 4 outcome, contributor and folder-map updates"`
