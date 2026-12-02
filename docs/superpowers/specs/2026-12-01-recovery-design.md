# Recovery plugin: design (Plan 4)

*Date: 2026-12-01 · Status: approved by the user 2026-12-01*
*Parent spec: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` §8 (Recovery), §4 (plugins), §9 (gamification rules), §11.4 (notifications). Builds on Plan 3: `docs/superpowers/specs/2026-11-13-habits-design.md` and `docs/superpowers/plans/2026-11-13-plan-03-outcome.md` ("Must do at the start of Plan 4").*

Everything below was said or confirmed by the user unless marked **[Claude's call]**.

---

## 1. Intent

Recovery is where people step away from something that hurts them, anything from alcohol to nail biting, with the same gentle design for all. It is a journal of recovery, not a treatment app.

The screen answers two questions: *how long have I been at this* ("In recovery since Oct 19 · 44 days") and *what have I won back* ("₹4,300 saved", "3 days 14 hours of time back", "120 nails not bitten"). Every day without a logged slip counts on its own; nobody has to check in. A slip is logged calmly, takes a little off the wins, and never resets anything.

The user's principles:

- **Kind, always.** No streaks, no resets, no red, no "0", no "streak lost". A slip never moves the "since" date or the day count.
- **Only what helps is shown.** The screen shows the since date, the day count and the wins. Clean days are tracked (for events and later use) but **never shown**.
- **A reason to come back, without nagging.** One gentle, generic notification if the person hasn't looked at Recovery that day.

## 2. Goals, non-goals, anti-goals

**Goals (Plan 4)**
- Create, edit, archive and delete tracked behaviours, from starters or blank.
- Up to 3 custom **wins** per behaviour (a count, a unit and an object, per day or per week). Just the running totals; no goals (the user removed them).
- A Recovery tab with one card per behaviour, and a page per behaviour.
- Log a slip for today or a past day; remove a slip logged by mistake. Offer a Slip reflection afterwards.
- Gentle milestone moments (1 week, 30 days, 90 days, 6 months, 1 year, then yearly).
- Recovery note and Slip reflection journal entries linked to their behaviour.
- One generic daily reminder, sent only if Recovery wasn't opened that day.
- A "Need support?" link (a stub for now, §10).
- Events for Gamification and Life stats, with nothing consuming them yet.
- **Prerequisites from Plan 3:** lift `Sheet` and a shared `PillButton` to `src/core/ui/` (with TalkBack hiding of content behind an open sheet), and merge Habits reminders into one alarm per time slot (§11).

**Non-goals (later; tracked in §15)**
- A real helpline list.
- A daily check-in screen, craving logs or mood tracking (the user scrapped the check-in: the notification is the check-in).
- XP and achievements (Plan 5), Life stats mapping (Plan 6).
- A "why I'm stepping away" field (the user declined it).

**Anti-goals: failure even if it works**
- Any streak or current-streak number, even optional.
- Showing a clean-day count, slip count, slip calendar or "days since last slip".
- A slip resetting or lowering the since date, the day count, or a milestone.
- Red, alarm styling, a big "0", or guilt copy ("You slipped", "Start again", "Don't give up now!").
- A notification or any lock-screen text that names a behaviour.
- Popping up support/helpline content uninvited.

## 3. Constraints (from the project)

- Expo SDK 58, TypeScript, Android first, no web. Local-only SQLCipher DB.
- **No network calls from the app.** The "Need support?" link hands a URL to the browser only when the user taps it (§10); that is the one user-initiated exception, and it carries nothing personal.
- Colours, spacing, radii and fonts only from `src/theme/tokens.ts`. Green = `positive`, blue = `accent`, tints = `tints.*`. No red; gentle notes use `textMuted`/`caution`.
- Plugins never import another plugin's internals; they talk through `EventBus` events and `PluginDefinition` contributions. Shared code goes to `src/core/`.
- Emit events only after a transaction commits; inside `db.transaction` use only `tx`.
- No RN `Modal`/`Alert`: sheets are in-tree overlays (H3 from Plan 3); date picker dialogs close when `locked` turns true.
- Notifications use generic text and never name a behaviour.
- Turning a plugin off keeps its data; its migrations still run.
- Reuse core: `@/core/days` (`daysBetween`, `addMonths`, `shiftDay`, `useToday`), `@/core/notifications` (`scheduledIds`, `scheduleManyAt`, `cancel`, `cancelByPrefix`, diff-based sync), `@/core/entry-links` (`newEntryHref`, `EntryLink`, `routeHref`), `<InlineConfirm>`.

## 4. A tracked behaviour

| Field | Required | Notes |
|---|---|---|
| Name | yes | Free text, trimmed, 1–40 chars **[Claude's call on the limit, same as Habits]**. |
| Emoji | yes | Same emoji sheet as Habits (lifted to core, §11) **[Claude's call]**. Default from the starter or 🌿. |
| In recovery since | yes | A date, today or earlier (never future). Defaults to today. Editable later. |
| Part of my life for | no | Years and months (steppers), **or** "As long as I can remember", **or** left blank. |
| Wins | no | 0 to 3 (§5). |

**"Part of my life for"** is shown on the behaviour's page as quiet context: "Part of your life for about 10 years" / "…for as long as you can remember". It is never used in maths or messages, and is kept for later use **[Claude's call]**.

**The day count** is inclusive: on the start date it reads "1 day", the next day "2 days" **[Claude's call]**. It counts from the start date and a slip never lowers it, so it isn't a streak.

**Starters** (pick one or "Start from scratch"), like Habits: a starter pre-fills the name, emoji and suggested wins with the amount left empty (costs vary) **[Claude's call on the list; the builder may refine]**:

| Starter | Emoji | Suggested wins |
|---|---|---|
| Smoking | 🚭 | money · saved (per day); time · of time back |
| Vaping | 💨 | money · saved |
| Alcohol | 🍷 | money · saved (per week) |
| Social media | 📱 | time · of time back |
| Nail biting | 💅 | count · nails · not bitten |
| Sugar | 🍬 | money · saved |
| Caffeine | ☕ | money · saved |
| Gambling | 🎲 | money · saved (per week) |

## 5. Wins

A win is something that adds up for every day without a slip. The user defines it as **a count, a unit and an object**:

| Part | Example | Notes |
|---|---|---|
| Count | `120` | How much one period without it gives back. A positive number; decimals allowed for money and time. |
| Per | day / week | Weekly amounts accrue a seventh per day. |
| Unit | `₹`, `hours`, `nails` | Free text, pre-filled by the kind. |
| Object | `saved`, `of time back`, `not bitten` | Free text. |

**Kinds pre-fill and format** **[Claude's call on the three kinds]**:
- **Money:** unit pre-filled with the phone's currency symbol (from the locale; editable). Totals show as currency with no decimals: "₹4,300 saved".
- **Time:** unit hours or minutes. Totals roll up: "3 days 14 hours of time back" (minutes roll into hours, hours into days).
- **Count:** unit is free text. Totals are whole numbers: "120 nails not bitten".

**How totals are worked out (approach A, chosen by the user):** nothing is accumulated in storage. Totals are computed on read from the behaviour, its wins' rate history and its slip days:

```
total(win) = Σ over each day d from start through today, d not a slip day:
               rate(win, d) / (per == "week" ? 7 : 1)
```

- **Today counts** (unless a slip is logged for today), so wins show something from day one **[Claude's call: reward generously]**.
- **Rate changes keep the past:** editing a win's count records a new rate that applies from that day on (that day included). Totals already built up never drop because of an edit. Several edits on one day keep only the last.
- **A win added later counts back from the start date** (its first rate applies from the start date) **[Claude's call]**.
- **Moving the start date** recomputes everything from the new date; a first rate always follows the start date.
- **Removing a win** deletes it and its history (inline confirm).
- Rounding happens only for display (money and counts to whole numbers, time to whole minutes before roll-up).

**No goals for now:** the user removed per-win goals; a win is just its running total (§15).

## 6. The Recovery tab

Header: "Recovery", with a **New** button **[Claude's call on placement, same as Habits]**.

**One card per active behaviour** (by creation order **[Claude's call]**):

```
🍷  Alcohol
    In recovery since Oct 19 · 44 days
    ₹4,300 saved
    3 days 14 hours of time back
```

- Tapping a card opens the behaviour's page.
- A milestone day shows a quiet line on the card ("30 days today.") **[Claude's call]**.
- Below the cards: a quiet **Archived (n)** link when any exist, then **Need support?** (§10).

**Empty state:** a short, warm invitation ("Stepping away from something? You can track it here, at your own pace.") and a **New** button.

## 7. A behaviour's page

Top to bottom:
- Header: emoji circle, name, "In recovery since Oct 19 · 44 days".
- "Part of your life for about 10 years" (if set), quiet.
- **Wins**, each as its running total.
- **Log a slip**: a calm, plain button (not red, not prominent; same weight as other actions).
- **From your journal**: linked Recovery notes and Slip reflections, newest first (date and type; tap opens the entry). Hidden when Journal is off. **Write a recovery note** sits here when Journal is on.
- Actions: **Edit**, **Archive**, **Delete** (Delete as a quiet text action at the bottom).
- A quiet **Fix a logged slip** text link at the very bottom, shown only if slips exist. It opens a sheet listing logged days (dates only, no count in the heading) with **Remove** on each. This is for correcting mistakes, not for review **[Claude's call]**.

**Archive:** the behaviour leaves the tab, its events and reminder contribution stop; everything is kept. It shows under Archived with **Unarchive**.
**Delete:** inline confirm ("Delete Alcohol? Its wins and logged days go too. Journal entries about it stay in your journal."). Journal entries remain with their chip.

## 8. Logging a slip

1. **Log a slip** opens a sheet: "Which day?" with **Today** selected and a date row to pick another day (from the start date to today; future days disabled). **Log it** / **Cancel**.
2. After logging, the sheet shows a calm line from a varied pool (§9) and, if Journal is on, "Want to write about it? Only if it helps." with **Write about it** / **Not now**. With Journal off, just the line and **Done**.
3. **Write about it** opens `/journal/edit` with `typeId=recovery.slip`, the slip's day, a link to the behaviour, and `returnTo` the behaviour's page.

Rules:
- That day stops counting for every win (one day's worth: a seventh of a weekly amount).
- A second slip on the same day changes nothing (no extra deduction) and says so kindly ("That day is already logged.").
- The since date, the day count and milestones never change.
- A slip on a day before the start date can't be picked.

## 9. Moments and copy

Same rules as Habits §8.3: calm, warm, varied, no exclamation marks in questions, no guilt, no "missed", no "streak", never "start again". The builder writes the pools; examples:

- **After a slip:** "Thanks for being honest with yourself. Your wins are still here." · "One day doesn't undo the others." · "Still in recovery since Oct 19."
- **Milestones** (1 week, 30 days, 90 days, 6 months, 1 year, then yearly; slips never affect them): a gentle sheet the first time Recovery is opened on or within 7 days after the milestone day, shown once per milestone per behaviour; later than that it's skipped quietly **[Claude's call]**. "30 days since Oct 19. That's yours."
  - **Which day [Claude's call]:** 1 week, 30 days and 90 days are the days the inclusive count reads 7, 30 and 90 (start + 6, + 29, + 89). 6 months and the years are calendar anniversaries of the start date via `addMonths` (Oct 19 → Apr 19; Jan 31 → Jul 31; clamped to month end). `recovery.milestone.days` carries the day count on that day.
  - Milestones that fell before the behaviour was created in the app (a backdated start) get no sheet, no card line and no event; they're history **[Claude's call]**. Moving the start date earlier doesn't replay them either.
- **No-repeat picker:** reuse Habits' approach (never the same line twice in a row per pool) **[Claude's call]**.

## 10. "Need support?" (stub)

A quiet text link at the bottom of the Recovery tab and of each behaviour's page. Tapping it opens the phone's browser on a Google search for **"support helpline near me"**, which names no behaviour; Google localises by the phone's region **[Claude's call on the query]**. The app sends nothing itself. It never appears uninvited. The real helpline design comes later (§15).

## 11. Prerequisites and the shared alarm budget

**Lift to core first** (from the Plan 3 handoff):
- `Sheet` → `src/core/ui/sheet.tsx`, with `importantForAccessibility="no-hide-descendants"` on the content behind an open sheet (TalkBack).
- A shared `PillButton` (replacing the six copies in Habits).
- The emoji sheet, so Recovery uses the same picker **[Claude's call]**.
Habits switches to the core versions with no visible change.

**Habits reminders: one alarm per time slot.** Habit reminders all share the same generic text and open the same tab, so they merge by time:
- A slot (a day and a time) is scheduled if any active, planned, unpaused habit has that reminder time that day and (for today) isn't done yet.
- Ticking the last undone habit of a slot cancels that slot for today.
- Ids become `habits.<day>.<HHMM>`. The diff sync cancels the old per-habit ids on its first run, since they're no longer planned.
- The 28-day window and the 400 cap stay. In practice the count drops to (distinct times per day × 28), e.g. 3 times → 84.

**Budget after this:** Habits ≤ 400, Recovery ≤ 28 (§12), Journal 1: at most 429 of Android's 500 per app.

## 12. The Recovery reminder

- One reminder for the whole plugin, not per behaviour **[Claude's call]**: on/off and a time, **on by default at 21:00** (an hour after the journal reminder, so they don't stack) **[Claude's call]**.
- **Where it's set [Claude's call]:** today Settings › Reminders is Journal's own screen, shown only while Journal is on. It moves to core: `PluginDefinition` gains an optional reminder-settings contribution (a label, on/off, a time, the plugin's settings keys), and the core Reminders screen lists the rows of enabled plugins. Journal's daily reminder becomes its first contribution with no visible change; Recovery adds the second. The Reminders row in Settings shows whenever any enabled plugin contributes one. `CONTRIBUTING.md` documents the contribution.
- It fires only on days Recovery hasn't been opened. Opening the Recovery tab (or a behaviour page) cancels today's reminder.
- Scheduled only while at least one active behaviour exists and Recovery is on.
- Smart scheduling like Habits: one-off notifications for the next **28 days**, ids `recovery.<day>.<hhmm>` (the time is in the id so a time change re-plans), diff-synced. Re-plan on app start, on opening Recovery, on creating/archiving/deleting a behaviour, on changing the setting, and on plugin enable. Turning Recovery off cancels them all.
- Content: title "SelfJournal", body "A gentle nudge from SelfJournal.", `data.url` `/recovery`.
- Permission: creating the first behaviour while the reminder is on asks for notification permission (Android 13+) through the same `withSystemPrompt` path, once. If denied, the Settings row shows the calm "Notifications are turned off…" note with "Open phone settings".

## 13. Journal connection

Same pattern as Habits (spec §11 there):
- **Links:** entries carry `{ pluginId: "recovery", refId: <behaviourId>, label: <name>, emoji }`. Recovery emits `entryLink.labelChanged` on rename or emoji change.
- **Index:** Recovery listens to `journal.entryCreated` / `journal.entryDeleted` and keeps `recovery_entry_links(entry_id, behaviour_id, day)`, which drives "From your journal".
- **Slip reflection** starts after a slip (§8), or from Journal's Add entry.
- **Recovery note** starts from a behaviour's page (**Write a recovery note**) or from Journal's Add entry.
- **From Journal's Add entry:** both types set `startRoute` to `/recovery/pick?type=<typeId>&day=<day>`, a Recovery screen asking "Which part of your recovery is this about?" with the active behaviours and **Not about one in particular** (continues without a link) **[Claude's call]**. With no behaviours, it skips straight to the editor without a link.
- **Fields:** existing `recovery.note` (Where from, What came up) and `recovery.slip` (What happened, How I feel) stay. Prompts from the slip sheet go in as `prompt`.
- **Journal off:** no "Write…" offers, no "From your journal" section, the slip sheet shows only its line. **Recovery off:** tab hidden, reminder cancelled, both types leave Journal's picker; existing entries stay readable with their chips.
- Known gaps (accepted, as in Habits): an entry deleted while Recovery is off leaves a stale index row; a rename while Journal is off keeps the old chip label.

## 14. Events Recovery emits (after commit)

Declared in `src/plugins/recovery/index.ts` via `AppEvents` augmentation. Nothing listens yet.

| Event | Payload | When |
|---|---|---|
| `recovery.created` | `{ behaviourId }` | Behaviour created. |
| `recovery.cleanDay` | `{ behaviourId, day }` | Once per **finished** day (before today) without a slip, for days on or after the day the behaviour was **created in the app**. Backdated days before that are history, not events **[Claude's call]**. Catches up on activate and on opening the app, from a stored "emitted through" day per behaviour. **After a gap [Claude's call]:** days while the app wasn't opened or Recovery was off are still emitted on the next catch-up (they were real days in recovery; whether they earn anything is Gamification's rule). Days while a behaviour was **archived** are skipped: unarchiving moves its "emitted through" to yesterday. |
| `recovery.slip` | `{ behaviourId, day }` | A slip is logged (any day). Consumers must never take XP or stats away (spec §8/§9). |
| `recovery.slipRemoved` | `{ behaviourId, day }` | A slip is removed. If that day was already processed, `recovery.cleanDay` is then emitted for it; consumers award at most once. |
| `recovery.milestone` | `{ behaviourId, days }` | A milestone day is reached (once each; not for milestones before the behaviour was created, §9). |

Archived behaviours emit nothing.

## 15. Later (tracked so nothing is lost)

1. **A real helpline list**: per-country, verified numbers bundled in the app, user-editable (replaces the §10 stub).
2. Gamification (Plan 5): XP for clean days, achievements such as "30 days in recovery"; at most once per `(behaviourId, day)`.
3. Life stats (Plan 6): mapping clean days to a stat.
4. Using "Part of my life for" somewhere meaningful, if the user wants.
5. Reordering behaviours; a per-behaviour reminder if ever wanted.
6. Goals per win (a target total with a label and a progress bar), if the user wants them back.
7. Tappable link chips that open the behaviour's page.

## 16. Data (migration `recovery:001`) **[Claude's call; the builder may refine]**

- `recovery_behaviours(id, name, emoji, started_on, history_years NULL, history_months NULL, history_always INTEGER, position, created_on, clean_emitted_through NULL, archived_at NULL, created_at, updated_at)`
- `recovery_wins(id, behaviour_id, position, kind ['money'|'time'|'count'], unit, object, per ['day'|'week'], created_at)`
- `recovery_win_rates(win_id, effective_from NULL, amount, PRIMARY KEY (win_id, effective_from))`; `NULL` means "from the start date".
- `recovery_slips(behaviour_id, day, created_at, PRIMARY KEY (behaviour_id, day))`
- `recovery_entry_links(entry_id PRIMARY KEY, behaviour_id, day)`
- Plugin settings: reminder on/off and time; the day Recovery was last opened; shown milestones; last message index per pool.

Routes **[Claude's call]**: `/recovery` (tab), `/recovery/new`, `/recovery/[id]`, `/recovery/[id]/edit`, `/recovery/archived`, `/recovery/pick`.

## 17. How we'll know it works

- Unit tests: win totals (daily and weekly rates, today counted, slips deducted once per day, rate changes keep the past, a win added later counts from the start, moving the start date), display formatting (currency, time roll-up, counts) day count, milestone choice and the 7-day window, clean-day event catch-up (created-on boundary, archived, slip removal), reminder planning (skip opened days, no behaviours, setting off), Habits slot merging (shared slot, last tick cancels, old ids cleaned), link index.
- Screen tests: tab cards and empty state, form (required name, up to 3 wins, starters), slip sheet (today and past, duplicate day, Journal on/off), Fix a logged slip, "Need support?" opens the search URL.
- On the emulator: create from a starter with two wins; backdate the start; log a past slip (wins drop by one day, since/day count unchanged); remove it; slip reflection from the sheet lands back on the page with a chip; Recovery note from Journal's Add entry via the picker; reminder fires with generic text only on a day Recovery wasn't opened; opening Recovery cancels it; Habits with shared times shows one alarm per slot; Recovery off hides the tab and types and cancels its reminder; lock with a sheet open; DB still encrypted.

## 18. Left to the builder

- Visual polish within tokens: card layout, sheet layouts, the milestone moment.
- Exact message pools (within §9's rules) and the starter list details.
- Number input and formatting details (decimal handling). The phone's currency symbol comes from `expo-localization`, which isn't installed yet: add it with `npx expo install expo-localization` (needs a prebuild).
- How catch-up of `recovery.cleanDay` is batched after a long absence.
- Splitting the work into tasks and their order (the core lifts and the Habits slot merge come first).
