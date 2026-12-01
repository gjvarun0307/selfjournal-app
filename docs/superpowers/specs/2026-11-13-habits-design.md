# Habits plugin: design (Plan 3)

*Date: 2026-11-13 · Status: draft for approval*
*Parent spec: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` §7 (Habits), §4 (plugins), §9 (gamification rules), §11.4 (notifications).*
*Mockups from the brainstorm: `.superpowers/brainstorm/44705-1794548867/content/` (`habits-flow.html`, `habits-times.html`, `habit-create.html`, `habit-emoji.html`). They are local and gitignored; this document is the source of truth.*

Everything below was said or confirmed by the user unless marked **[Claude's call]**.

---

## 1. Intent

Habits is where people build good habits, from brushing their teeth at night to learning piano. The user's evening goes like this: open the app, see only what's still left to do today, tick it, get a small warm "done", and optionally write a few words in the journal about it.

Two principles shape every detail:

- **Reward generously, even the small things.** Marking a habit done should feel good every time. The user's view: this small dopamine is nothing next to Instagram or YouTube, so be generous.
- **Never punish or demotivate.** There's always another chance to try the habit. No streaks, no missed counts, no "missed" wording, no failure messages, no red. A weekly goal is mentioned when reached and never when not.

## 2. Goals, non-goals, anti-goals

**Goals (Plan 3)**
- Create, edit, pause, archive and delete habits.
- A Habits tab that lists what's still to do today, ordered by time of day.
- Tick done with a small celebration, then an optional, varied journal prompt.
- A page per habit: since date, counts that only go up, and a calendar with done / done-with-entry / paused days.
- Habit win journal entries linked to their habit, created from Habits or from Journal.
- Optional per-habit reminders with generic text.
- Events for Gamification and Life stats (`habit.completed` etc.), with nothing consuming them yet.

**Non-goals (later; tracked in §13)**
- XP and achievements (Plan 5) and Life stats mapping (Plan 6). Habits only emits events now.
- Curated starters by kind, a "how to use it well" note per plugin, starred entries on a habit page, more stats.
- Reminders that name the habit.

**Anti-goals: failure even if it works**
- Any streak, or any counter that resets.
- Showing missed days, failed weeks, or "missed" wording. A day without a tick is just an empty day.
- Red or alarm styling; guilt copy ("Don't break the chain", "You forgot").
- Hiding a habit because of the clock (it reads like a deadline).
- Tracking the tiny version separately (it would make a small win a lesser tick).
- A notification that names a habit.

## 3. Constraints (from the project)

- Expo SDK 58, TypeScript, Android first, no web. Local-only, SQLCipher DB. No network.
- Colours, spacing, radii and fonts come only from `src/theme/tokens.ts`. Green = `positive`, blue = `accent`, tints = `tints.*`. No new colour literals.
- Plugins never import another plugin's internals. They talk only through `EventBus` events and `PluginDefinition` contributions. Code both plugins need moves to `src/core/`.
- Emit events only after a transaction commits. Inside `db.transaction` use only `tx`.
- RN `Modal`/`Alert` render above the lock overlay: close them when `locked` turns true.
- Notifications use generic text and never name a habit (user confirmed for Habits: "a journal app, equal to a diary").
- Turning a plugin off keeps its data; its migrations still run.

## 4. Habit model

A habit has:

| Field | Required | Notes |
|---|---|---|
| Name | yes | Free text, trimmed, 1–40 chars **[Claude's call on the limit]**. |
| Emoji | yes, defaulted | Any single emoji (§7.3). Default ✨ until chosen. |
| How often | yes, defaulted | *Every day* (default), *N times a week* (1–6), or *specific weekdays* (at least one). |
| Usually | yes, defaulted | Morning, Afternoon, Evening or Any time (default). |
| Tiny version | optional | Free text, e.g. "5 minutes". Cosmetic reminder only; never tracked. |
| Why it matters to you | optional | Free text, shown quietly on the habit's page. |
| Colour | yes, defaulted | One of the six card tints. Default `sage` **[Claude's call]**. |
| Started | yes, defaulted | A day ≤ today. Default today. For habits already under way. |
| Reminders | optional | Zero or more times of day (§10). Default none. |

**Weekly goal** exists only for *N times a week* habits **[Claude's call]**. *Every day* and *specific weekdays* habits have no weekly goal, so nothing can ever be "short" for them.

**Week** = Monday to Sunday **[Claude's call]**.

**Day boundary** = the local calendar day, same as Journal. `days.ts` (`DayKey`, `dayKey`, `shiftDay`, `dayLabel`) moves from `src/plugins/journal/` to `src/core/days/` so both plugins use it **[Claude's call]**.

## 5. Checks (marking done)

- A check is (habit, day). At most one per day. Ticking again on a done day does nothing.
- Any day from the habit's existence up to today can be ticked or unticked, from the calendar. **Future days can't be ticked.**
- Ticking a day before the *Started* day moves *Started* back to that day **[Claude's call]** ("since" should never contradict the calendar). In the form, *Started* can't be set later than the earliest check.
- Unticking removes the check. A linked journal entry stays in the journal and keeps its link; the calendar just shows no dot for that day. Ticking the day again brings the blue dot back.
- Paused days can be ticked too (the user: done days in a pause keep their dot).

## 6. The Habits tab (today's list)

Header: "Habits", then the date.

**What's in the to-do list:** active (not archived) habits that are *planned today*, not done today, and not paused today.

- *Every day*: planned every day.
- *Specific weekdays*: planned on those weekdays.
- *N times a week*: planned every day of the week, **including after this week's goal is reached** (the user: it shows the normal way, with no "goal done" flair, which could numb the motivation). Its row reads "n of N this week" until the goal is reached, then just "N × a week" **[Claude's call on the row text]**. Extra ticks count like any other.

**Ordering by time of day** (the clock never hides anything; it only orders and fades):

1. The current part of the day ("This morning" / "This afternoon" / "This evening").
2. "Any time".
3. "Still open from earlier": habits from earlier parts of the day. Never "missed"; doing it late counts the same.
4. "Later today": habits from later parts of the day, shown faded but tickable.

Parts of the day: Morning until 12:00, Afternoon 12:00–17:00, Evening from 17:00 **[Claude's call]**. Empty sections are left out. Within a section, the order is the user's order (by creation for now **[Claude's call]**; reordering can come later).

**Folds at the bottom** (collapsed, one tap to open, rows still tickable/untickable):
- "Done today (n)": ticked today. Untick from here to fix a mis-tap.
- "Not planned today (n)": weekday habits on their off days.

Paused habits don't appear on this list at all. A quiet "All habits" link at the bottom opens the full list (§9.4).

Tapping a row's name opens the habit's page. Tapping the circle ticks it.

**Empty states:**
- No habits yet: a short, warm invitation and a "New habit" button.
- Everything planned is done: a calm "That's everything for today." (no confetti) with the folds below.

A "New habit" button lives in the header **[Claude's call on placement]**.

## 7. Creating and editing a habit

### 7.1 Starters
"New habit" first shows a short flat list of starters plus "Make my own". A starter pre-fills the form; everything stays editable. The initial list **[Claude's call; the user wants these carefully curated by kind later, §13]**:

| Starter | Emoji | How often | Usually | Tiny version |
|---|---|---|---|---|
| Drink a glass of water | 💧 | Every day | Morning | One glass |
| Read a few pages | 📖 | Every day | Evening | One page |
| Go for a walk | 🚶 | 4 × a week | Any time | Around the block |
| Stretch | 🧘 | Every day | Morning | One minute |
| Brush teeth at night | 🪥 | Every day | Evening | — |
| Practise an instrument | 🎵 | 4 × a week | Any time | 5 minutes |

### 7.2 The form
One scrolling screen:

- **Live preview card** at the top, updating as you type (emoji circle in the habit's colour, name, tiny version).
- **Emoji circle + Name** side by side: the emoji is a round "profile picture" in the habit's colour with a small pencil badge.
- **How often**: chips *Every day* / *N × a week* (with a stepper, 1–6) / *Specific days* (weekday toggles).
- **Usually**: chips *Morning* / *Afternoon* / *Evening* / *Any time*.
- **Tiny version** (optional), **Why it matters to you** (optional, multi-line).
- **Colour**: the six tints.
- **Started**: a date picker, default today, no future dates.
- **Reminder**: *Off* by default; "+ Add a time" adds a time (several allowed). A line under it says reminders never name the habit.
- **"Start this habit"** button (create) or **"Save"** (edit).

Only the name is required. Leaving with unsaved changes asks to discard (same guard pattern as the journal editor).

Editing uses the same form. Changing *How often* or *Usually* only affects today onwards. Past checks and reached weeks never change (§8.2).

### 7.3 Emoji picker
Tapping the emoji circle opens a bottom sheet:

- A large preview circle.
- **One text field** that accepts an emoji typed from the keyboard's emoji key or pasted from anywhere. It keeps **only the last single emoji** (one grapheme cluster, including ZWJ sequences, skin tones and flags).
- If the input contains no emoji (e.g. "piano" was pasted), the field keeps the previous emoji and shows a gentle line: "That doesn't look like an emoji. Try your keyboard's 😊 key." No error colour.
- "Used recently" (the last 8 emoji used on habits **[Claude's call]**) and "A few to start with" (a small fixed set) as tappable shortcuts.
- "Use this" confirms.

No name-to-emoji matching (the user dropped it: a full list isn't worth it). Grapheme splitting: the builder checks whether Hermes on SDK 58 has `Intl.Segmenter`; if not, use a small, well-known grapheme library or an `\p{Extended_Pictographic}`-based matcher. That's the builder's choice, with tests for ZWJ, skin-tone and flag emoji.

### 7.4 After creating: the "starting" prompt
Right after "Start this habit", if Journal is on: a one-time, skippable sheet:
- "🎹 Piano · starts today"
- "Want to write a few words about starting?" / "What made you want to begin? It becomes the first page of this habit's story."
- **Write about it** opens a Habit win entry (§11) linked to the habit. **Not now** closes it, and nothing more is asked.

## 8. Ticking done: the moment

### 8.1 On the Habits tab (today)
Tapping the circle:
1. The circle fills with a soft animation, plus a light haptic tap (`expo-haptics`, new dependency, installed with `npx expo install`) **[Claude's call]**.
2. A bottom sheet appears with:
   - a pill "🎹 Piano · done today";
   - a second pill **only if this tick reached the week's goal**: "Weekly goal reached · 4 of 4";
   - **one** warm line, chosen in this priority order:
     1. **milestone**, if this tick makes the total days done hit **3, 7, 15, 30, 60, 120, 180 or 365** (the user's list; more after 365 can come later): e.g. "That's 30 days of piano." Days done are a total, not in a row, so the wording never implies a streak;
     2. **anniversary**, on the first tick on or after each anniversary of *Started*: 1, 3, 6 and 9 months, 1 year, then every year (the user's list). E.g. "Three months since you started piano." Each one is shown at most once; if several were passed during a long gap, only the latest is shown **[Claude's call]**. A paused or idle habit gets none (there's no tick to show it on). Shown anniversaries are remembered in plugin settings per habit **[Claude's call]**;
     3. **first time**, if this is the habit's very first check: e.g. "The first one. Here's to many more." **[Claude's call]**;
     4. **welcome back**, if the gap since the previous check is at least `max(7, 2 × usual interval)` days, not counting paused days. The usual interval is 1 day for *every day*, 7 / N for *N × a week*, and 7 / (number of weekdays) for *specific weekdays*. So a once-a-week habit gets it after 14 days, not every week **[Claude's call]**. E.g. "Good to see piano again.";
     5. otherwise a varied encouragement, e.g. "Nice. That's one more.";
   - if Journal is on, the **journal question** (varied, §8.3) with **Write about it** and **Not now**;
   - if Journal is off: just the pills and the warm line, and the sheet closes itself after a few seconds or on tap **[Claude's call]**.
3. The habit moves into "Done today".

**Not now** ends it. No later reminder, badge or follow-up about writing (the user: "life is busy").

### 8.2 Counts that only go up (with honest corrections)
- **Days done** = number of checks. Unticking a mis-tap lowers it. That's a correction, not a punishment.
- **Weekly goals reached** (N × a week only): when a tick brings the week's count to the target, the week is recorded as reached, with the target at that moment. Unticking in that same week, which drops the count below that recorded target, removes the record (a mis-tap fix). Later edits to the target never change past weeks **[Claude's call]**. Weeks below target are never recorded or shown.
- Milestones and welcome-back lines are shown at the tick; nothing is stored for them (a milestone can show again only if unticking and re-ticking crosses it again, which is fine). Anniversaries are remembered so each shows once. Gamification will turn milestones into trophies later.

### 8.3 Varied messages
- Three pools of short lines: encouragement, journal questions, and the starting prompt. Each pool has at least 12 lines **[Claude's call]**. Lines may include the habit's emoji and name ("Anything special happen at the piano today?" needs a per-name phrasing, so habit-specific lines use the plain name: "How did piano go today?").
- Pick at random, never repeating the last line shown from that pool **[Claude's call]**. The last index per pool lives in the plugin's settings.
- The copy is kind and plain: no exclamation marks in questions, no "you should", no guilt.

### 8.4 From the calendar (past days)
Tapping a day on a habit's calendar opens a small sheet for that day:
- Not done: **Mark done** (no celebration sheet; a quiet confirmation).
- Done: **Write about this day** (if Journal is on and there's no linked entry yet) and **Unmark**.
- Done with entry, or a blue ring: tapping the day **opens the journal entry** directly (the user's ask). A long-press on any day opens its day sheet (with **Unmark** and **Write about this day**) **[Claude's call]**.
- Future days: not tappable.

## 9. A habit's page

### 9.1 Layout (top to bottom)
- Back to Habits; header with the emoji circle (habit colour), name, then "Since Oct 3 · 4 times a week · Any time".
- Tiny version line (green), if set: "Tiny version: 5 minutes. On busy days, that counts."
- Why it matters to you, if set, in quiet text.
- Stat tiles: **Days done** (all time) and, for N × a week habits, **Weekly goals reached**. Nothing about missed days.
- **Calendar**: one month at a time, swipe or arrows to earlier months back to *Started*; today outlined.
  - green dot under the date = done;
  - blue dot = done and has a linked journal entry; tapping opens the entry (the newest, if a day has several) **[Claude's call]**;
  - **blue ring** (outline, no fill) = a linked journal entry on a day that isn't ticked, e.g. the "starting" entry, or a Habit win written for an unticked day. Tapping opens the entry. Writing never ticks the day (the user's choice). Ticking that day later turns the ring into a blue dot;
  - paused days = faded, hatched background; their dots still show if done;
  - legend under the calendar.
- **Write about today**: shown only when it's done today, Journal is on, and there's no linked entry today. (The tick sheet's journal question likewise isn't shown when today already has a linked entry **[Claude's call]**.)
- Actions: **Edit**, **Pause…**, **Archive**, **Delete** (Delete at the bottom, as a quiet text action).

### 9.2 Pausing
- "Pause…" opens a sheet with a **From** date and an optional **Until** date. Any range is allowed, including the past (people forget to pause) and open-ended ("until I resume").
- While paused today, the habit is off today's list and its reminders don't fire. The page shows "Paused since Nov 3" with **Resume**.
- Several pauses over time are fine. Overlapping ranges merge, and future ranges are allowed **[Claude's call]**.
- Pauses never remove checks. Weekly goals ignore pauses (the user doesn't mind: a short week simply isn't mentioned).
- Pauses can be removed from the page's pause list **[Claude's call]**.

### 9.3 Archive and delete
- **Archive**: the habit leaves today's list and its reminders stop; everything is kept. It shows under "Archived" in All habits, with **Unarchive**.
- **Delete**: an inline confirm ("Delete Piano? Its days and pauses go too. Journal entries about it stay in your journal."). It removes the habit, its checks, pauses, reached weeks and link records. Journal entries remain, with their chip label as it was.

### 9.4 All habits
A plain list: Active (with paused ones marked "Paused"), then Archived. Tapping opens the habit's page.

## 10. Reminders

- Per habit: zero or more times. Content is generic: title "SelfJournal", body "A gentle nudge from SelfJournal." **[Claude's call on wording]**. It never names the habit.
- **Smart scheduling (the user chose a four-week window):** instead of a repeating trigger, keep one-off notifications scheduled for the next **28 days**. If the app isn't opened for four weeks, habit reminders quietly stop until it is opened again (the daily journal reminder is unaffected). Skip days the habit isn't planned or is paused. (Weekly habits keep their reminders after the goal is reached, like their row.) Re-plan on app start, on every tick or untick, on habit edit, pause, archive or delete, and on plugin enable. A habit already done today has today's remaining reminders cancelled. This avoids nudging about something already done.
- Permission: adding the first reminder time asks for notification permission (Android 13+) if it isn't granted yet, through the same `withSystemPrompt` path the journal reminder uses. If it's denied, the form shows the same calm "Notifications are turned off…" note and "Open phone settings".
- Tapping a habit reminder opens the Habits tab.
- **Shared notifier [Claude's call]:** the expo-notifications wrapper (`Notifier`, `toState`, channel `reminders`) moves from `src/plugins/journal/` to `src/core/notifications/`. Journal's daily reminder keeps working unchanged on top of it. Habit notification ids are `habits.<habitId>.<day>.<HHMM>`.
- Turning Habits off cancels all its notifications; turning it on re-plans them.

## 11. Habit win entries: the Habits ↔ Journal connection

This is the Plan 3 prerequisite from the Plan 2 outcome doc. The design keeps plugins decoupled: Habits never reads Journal's tables, and Journal never reads Habits'.

### 11.1 Entry links (Journal gains a generic concept) **[Claude's call]**
- A journal entry can carry **links**: `{ pluginId, refId, label, emoji }`, e.g. `{ "habits", "<habitId>", "Piano", "🎹" }`. Journal stores them in its own new table (migration `journal:002`, e.g. `journal_entry_links(entry_id, plugin_id, ref_id, label, emoji)`).
- The entry card and detail show each link as a small chip ("🎹 Piano"). Chips aren't tappable in Plan 3 **[Claude's call]**.
- The editor route **`/journal/edit`** (which already takes `day` + `typeId` for a new entry; `/journal/new` is the type picker) gains params: prefilled field values, one link, and an optional `prompt` shown as the note field's placeholder. These params are a public contract for any plugin.
- A generic core event, `entryLink.labelChanged { pluginId, refId, label, emoji }`, lets the owner plugin refresh the chip snapshot. Journal handles it by updating its link rows. Habits emits it on rename or emoji change.

### 11.2 Events (Journal emits; payloads gain links)
- `journal.entryCreated { entryId, typeId, day, links }` (existing event, payload extended).
- `journal.entryDeleted { entryId, day, links }` (new).

### 11.3 Habits keeps its own index
- Habits listens to `journal.entryCreated` / `journal.entryDeleted` and keeps `habit_entry_links(entry_id, habit_id, day)`. That's what drives the blue dots and rings and the "has an entry today" checks. Receiving a link never adds a check.
- Known gap **[Claude's call, accepted]**: if an entry is deleted while Habits is off, Habits misses the event and keeps a stale link. Tapping that blue dot then shows Journal's calm "This entry isn't here any more." On that screen nothing breaks. Plan 3 adds no sync mechanism for it.

### 11.4 Where Habit win entries start
- **From Habits:** the tick sheet, the starting prompt, "Write about today" and a calendar day's "Write about this day". Each navigates to `/journal/edit` with `typeId=habits.win`, `day`, the habit field prefilled with the name, the link, and the question as `prompt`.
- **From Journal's Add entry:** the "Habit win" type is contributed by Habits. A new optional `EntryTypeDefinition.startRoute` lets a type say "creation starts at my route" **[Claude's call]**. Habit win sets it to `/habits/win?day=<day>`, a Habits screen listing that day's done habits ("Which habit is this about?"). Picking one continues to `/journal/edit` as above. If none were done that day, the screen says so kindly and lists all active habits instead **[Claude's call]**.
- The Habit win type keeps its fields (habit name as title, note, photos).

### 11.5 Plugin on/off
- **Habits off:** tab hidden, reminders cancelled, Habit win missing from Journal's type picker (existing behaviour for disabled plugins). Existing Habit win entries stay readable, with their chips.
- **Journal off:** nothing journal-related is offered anywhere, in the app or as a notification (the user's rule). No journal prompts or "Write about…" buttons. Journal's daily reminder is already cancelled when Journal is turned off. Blue dots show as green and blue rings aren't shown (they can't open anything) **[Claude's call on the dots]**.

## 12. Events Habits emits (after commit)

Declared in `src/plugins/habits/index.ts` via `AppEvents` augmentation:

| Event | Payload | When |
|---|---|---|
| `habit.created` | `{ habitId }` | Habit created. |
| `habit.completed` | `{ habitId, day }` | A check is added (any day, including past). |
| `habit.uncompleted` | `{ habitId, day }` | A check is removed. Consumers must never take XP or stats away (spec §9). |
| `habit.weeklyGoalReached` | `{ habitId, weekStart }` | A week is recorded as reached. |

Nothing listens yet. Gamification (Plan 5) and Life stats (Plan 6) will.

## 13. Later (tracked so nothing is lost)

1. **A "how to use it well" note for each plugin** (a README in the app). For Habits it includes the tiny version tip.
2. **Starters curated by kind:** daily habits (brushing, water), hobbies (piano), things in between (gym), and anything missing. Carefully researched.
3. **A starter variant for hobbies you already do**, with a past *Started* date.
4. **Starred journal entries on a habit's page**, with the "starting" entry featured there.
5. **More habit stats**, after the user reads up on what makes habits stick.
6. Reordering habits within a section.
7. Habit milestones as Gamification trophies (Plan 5); habit → Life stats mapping (Plan 6).
8. Reminders that name the habit, as an option, if ever wanted.
9. Tappable link chips in Journal that open the habit's page.

## 14. Data (Habits' own tables, migration `habits:001`) **[Claude's call; the builder may refine]**

- `habits(id, name, emoji, tint, freq_kind ['daily'|'weekly'|'weekdays'], weekly_target, weekdays_mask, time_of_day ['morning'|'afternoon'|'evening'|'any'], tiny_version, why, started_on, reminder_times JSON, position, archived_at, created_at, updated_at)`
- `habit_checks(habit_id, day, created_at, PRIMARY KEY (habit_id, day))`
- `habit_pauses(id, habit_id, from_day, until_day NULL)`
- `habit_weeks_reached(habit_id, week_start, target, PRIMARY KEY (habit_id, week_start))`
- `habit_entry_links(entry_id PRIMARY KEY, habit_id, day)`
- Plugin settings: recent emoji list; last message index per pool.

Routes **[Claude's call]**: `/habits` (tab), `/habits/new`, `/habits/[id]`, `/habits/[id]/edit`, `/habits/all`, `/habits/win`.

## 15. How we'll know it works

- Unit tests for: the planned-today rules, time-of-day ordering, weekly goal recording and correction, the milestone/anniversary/first-time/welcome-back choice, the no-repeat message picker, the emoji grapheme filter, pause merging, reminder planning (skip done, paused, not planned), the link index from events, and the `/journal/edit` params.
- Screen tests for: the tab sections and folds, the tick sheet (with Journal on and off), the habit page calendar dots, the form's required name, and the emoji sheet's non-emoji message.
- On the emulator: create from a starter, write the starting entry (blue ring on today), tick and get the sheet, write a linked entry (blue dot appears and opens it), untick from "Done today", pause a past range (hatched, dots kept), a reminder fires with generic text and is skipped on a day already done, Habit win from Journal's Add entry, Habits off hides the type and cancels reminders.

## 16. Left to the builder

- Visual polish within tokens: the animation, the sheet layout, the hatch pattern, the calendar look.
- The exact message pools (within §8.3's rules), and the fixed emoji shortcut set.
- Grapheme handling (§7.3), date pickers, and how swiping months works.
- Whether reminder re-planning runs on app start through `activate` or a hook, as long as the triggers in §10 hold.
- Splitting the work into tasks, and the order (the core moves of `days.ts` and the notifier, plus Journal links, come first).
