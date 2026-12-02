# SelfJournal

Local-only, encrypted, plugin-based self-help/journal app. Expo SDK 58, Expo Router, TypeScript, Jest (jest-expo). Android first, open source.
Spec: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` · Roadmap: `docs/superpowers/plans/2026-11-12-roadmap.md` · Plans: `docs/superpowers/plans/`.
Plans run task-by-task with `superpowers:subagent-driven-development`; progress = checked boxes in the plan + `git log`.

## Commands
- `npm test` (jest) · `npx tsc --noEmit` · `npx expo lint` (ESLint flat config `eslint.config.js`, eslint-config-expo incl. the React Compiler's hooks rules; must report 0 problems) · `npx expo run:android` (dev build; needs a device/emulator).
- `android/` and `ios/` are generated (CNG), not committed. After changing native config/plugins: `npx expo prebuild --clean`.
- Install Expo packages with `npx expo install <pkg>`; non-Expo dev-only with `npm i -D`.
- Expo APIs change per SDK: read docs for the `expo` major in `package.json` (https://docs.expo.dev/versions/v58.0.0/, https://docs.expo.dev/llms.txt). Never answer from memory.
- Load the relevant installed expo skills (expo-overview, expo-router, expo-ui, expo-native-ui, expo-design-system, expo-animation) before UI/Expo work. Don't install new skills without asking the user.

## Folder map (`@/` = `src/`)
- `src/app/` Expo Router routes only (`(tabs)/` incl. `habits`, `recovery`, `me`, `settings/` incl. `settings/reminders`, `journal/` (`new`, `edit`, `[id]`), `habits/` (`new`, `[id]/index`, `[id]/edit`, `all`, `win`), `recovery/` (`new`, `[id]/index`, `[id]/edit`, `archived`, `pick?typeId=&day=`), `gamification/trophies`, `onboarding.tsx`, `_layout.tsx`); thin, they render `src/screens/*` or `src/plugins/<id>/screens/*`.
- `src/screens/` screens: `lock/` (LockGate, `useAppLock`, PIN pad), `onboarding/`, `settings/` (incl. `reminders-screen.tsx`: one row per enabled plugin's `reminder`), `me/` (Me tab: enabled plugins' `meSection`s by `order`, then Settings), `plugin-overlays.tsx` (`<PluginOverlays>`: enabled plugins' `overlay`s, rendered inside LockGate).
- `src/core/db/` `types.ts` (`Db`), `serialized-db.ts` (FIFO + transactions), `migrations.ts`, `core-migrations.ts`, `expo-db.ts` (SQLCipher), `test-db.ts` (better-sqlite3 for tests).
- `src/core/security/` `db-key.ts` (key in SecureStore), `pin.ts` (PBKDF2 hash, grace period), `app-lock-store.ts`.
- `src/core/entry-types/` `types.ts` (`EntryTypeDefinition`, field kinds, `startRoute`), `validate.ts` (type-id/field checks, `normalizeFields`). Plugins contribute types via `PluginDefinition.entryTypes`.
- `src/core/entry-links.ts` `EntryLink` (a journal entry's chip pointing at another plugin's item), the `/journal/edit` contract (`newEntryHref`, `parseNewEntryParams`), `routeHref`, event `entryLink.labelChanged`.
- `src/core/days/` `days.ts` (`DayKey`, `shiftDay`, `weekday`, `weekStart` (Monday), `daysBetween`, `addMonths`, `dayLabel`), `format.ts` (`shortDate` "Nov 3", `MONTH_NAMES`), `use-today.ts` (`useToday`, follows midnight on resume/focus).
- `src/core/notifications/` `types.ts` (`Notifier`, `PermissionState`), `notifier.ts` (`expoNotifier`: `scheduleDaily`, `scheduleAt`, `scheduleManyAt`, `scheduledIds`, `cancel`, `cancelByPrefix`; sync reminders as a diff, never cancel-all then re-add), `apply-plan.ts` (`applyPlan(n, prefix, items, content)`: the shared diff; it keeps any id already scheduled, so ids must encode everything that changes the alarm, the day and the time), `reminder-setting.ts` (`ReminderSetting`, `readReminderSetting`/`writeReminderSetting` under the plugin's `reminder.*` keys, `askOnce`), `reminder-contributors.ts`, `use-notification-routes.ts` (a tap opens `data.url`; used in the root layout).
- `src/core/ui/` `inline-confirm.tsx` `<InlineConfirm>` (in-tree confirm; never `Alert`), `sheet.tsx` (`<Sheet>` in-tree bottom sheet, `sheetBehindProps` hides content behind it from TalkBack), `pill-button.tsx` (`<PillButton>` filled/outline/quiet), `emoji-sheet.tsx` (`<EmojiSheet>`, `rememberEmoji`; recents in the caller's scoped settings), `date-dialog.ts` (Material date dialog day helpers), `keyboard-form.tsx` (`<KeyboardForm>`: root of a form screen with a ScrollView and a bottom bar; keeps both above the soft keyboard, since edge-to-edge Android no longer resizes the window), `use-changed.ts` (`useChanged(value)`: true in the render where `value` changed; reset own state there, e.g. `if (useChanged(locked) && locked) setPicking(false)`, never `setState` in an effect).
- `src/core/emoji.ts` `lastEmoji`. `src/core/messages/pick.ts` `pickIndex` (random line, never the last one twice). `src/core/locale.ts` `currencySymbol()` (from the device locale, expo-localization).
- `src/core/media/` encrypted photo store: `media-store.ts` (import/commit/load/remove/sweep), `expo-media.ts` (AES-GCM, files in `files/media/<id>.full|.thumb`), `test-media.ts`, `use-media-uri.ts`, `media-image.tsx` (`<MediaImage>`).
- `src/core/rewards/` `types.ts` (`XpRule`/`xpRule`, `AchievementDef`, `RewardsContribution`, `RewardSource`, `Tier`), `validate.ts` (host checks ids, xp, targets). Plugins contribute via `PluginDefinition.rewards` (`src/plugins/<id>/rewards.ts`); Gamification reads `ctx.plugins.rewardSources()`.
- `src/core/events/` `bus.ts` (`EventBus`), `types.ts` (`AppEvents`, augmented per plugin).
- `src/core/plugins/` `types.ts` (`PluginDefinition` incl. `rewards`, `meSection`, `overlay`; `PluginContext` incl. `plugins: PluginDirectory`; `PluginTab`, `ReminderContribution`), `host.ts` (migrations + activation; boot-time emits wait until every enabled plugin has activated; `meSections(ids)`, `overlays(ids)`, `entryTypes(ids)`: pass `useEnabledPlugins()`'s value), `tabs.ts`, `use-enabled-ids.ts`.
- `src/core/settings/app-settings.ts` key/value settings in the DB. `src/core/app-provider.tsx` boots services; hooks `useHost`, `useBus`, `useAppSettings`, `useEnabledPlugins`, `usePluginContext`, `useMedia`.
- `src/plugins/<id>/index.ts` one plugin each; its screens in `src/plugins/<id>/screens/`; `src/plugins/index.ts` exports `ALL_PLUGINS`.
- `src/plugins/journal/` emits `journal.entryCreated`/`entryDeleted` and `journal.entryUpdated { entryId, day }` (after an edit commits), all after commit.
- `src/plugins/habits/` `types.ts`, `habits-service.ts` (habits, checks, pauses, weeks reached, entry-link index), `use-habits.ts`, `schedule.ts` (planned days, parts of day, weekly counts, pauses), `celebration.ts`/`messages.ts` (tick-moment copy), `starters.ts`, `reminders.ts` (`habits.<day>.<hhmm>` ids, one alarm per time slot, 400 cap), `entry-types.ts` (`habits.win`); `screens/` holds the tab, sheets (in-tree overlays), form, habit page, calendar, All habits, win picker.
- `src/plugins/recovery/` `types.ts`, `recovery-service.ts` (behaviours, wins with dated rates, slips, clean-day/milestone catch-up and events, entry-link index incl. `type_id` from `recovery:002`, last opened day, archived windows in `recovery_archived_ranges` from `recovery:003`: no `cleanDay` inside one; catch-up and slips share one serialized chain), `use-recovery.ts`, `wins.ts` (day count, win totals: D5 maths, `cleanDaysToEmit`), `format.ts`, `milestones.ts`, `messages.ts`, `starters.ts`, `reminders.ts` (`recovery.<day>.<hhmm>` ids, one a day at the set time, skipped today once Recovery is opened; serialized sync), `entry-types.ts` (`recovery.note`, `recovery.slip`, both `startRoute` `/recovery/pick`); `screens/` holds the tab, behaviour card and page, form (`form-controls.tsx`, `wins-editor.tsx`, `starter-picker.tsx`), slip, fix-slips and milestone sheets, archived list, entry picker, support link.
- `src/plugins/gamification/` `gamification-service.ts` (award log `gamification_awards`, one row per key `xp:<ruleId>:<key>`/`unlock:<id>`, total = `SUM(xp)`; best-so-far `gamification_progress`; one queue for awards and checks, `gamificationSettled()`; buffered celebrations, `takeCelebrations()`), `levels.ts` (XP to reach L = `25·L·(L−1)`, `tierXp`), `platinum.ts` (`platinumDue`, `inWindow`), `banners.ts` (`toBanners`: 3+ unlocks collapse to one, highest level only), `use-gamification.ts`; `screens/` Me section (order 10), trophy case, unlock banner (the overlay). Nothing is ever taken away.
- `src/theme/` `tokens.ts` (single source of colours/spacing/radii/fonts; `tiers` bronze/silver/gold/platinum), `use-theme.ts`.
- Tests colocated: `foo.ts` -> `foo.test.ts(x)`.

## Global constraints
- Android first; iOS not a release target; **no web**. Don't add `.web.tsx` variants.
- Local-only data. No backend, no accounts, no analytics, no telemetry. **No network calls in this plan.**
- **No `expo-updates` / EAS Update.** (Ignore the old template advice on EAS cloud builds/`eas update`/bun.)
- Install Expo packages with `npx expo install <pkg>`. Non-Expo dev-only packages with `npm i -D`.
- Native folders (`android/`, `ios/`) are generated (CNG) and **not committed**.
- Android Auto Backup must be off: `android:allowBackup="false"`.
- Database encrypted with SQLCipher; key generated on first launch, stored via `expo-secure-store`, **never derived from the PIN**.
- Notifications use generic text and never name a habit or behaviour (Habits and Recovery reminders: "SelfJournal" / "A gentle nudge from SelfJournal."; a tap opens `/habits` or `/recovery`).
- No streaks that reset, no shaming copy, no red alarm styling anywhere.
- Colours, spacing, radii and fonts come from `src/theme/tokens.ts`. No hard-coded colour literals in components.
- Plugins never import another plugin's internals. They communicate only via `EventBus` and their `PluginDefinition`.
- Plugin ids: `journal`, `habits`, `recovery`, `gamification`, `lifestats`. All enabled on first launch.
- Turning a plugin off keeps its data. Its migrations still run, and only its activation stops.
- File names kebab-case; tests colocated as `*.test.ts(x)` beside the file.

## Gotchas
- Inside `db.transaction(async tx => …)` use ONLY `tx`. Calling the outer `db` inside the callback deadlocks (the transaction holds the queue).
- Never emit or await events inside `db.transaction`; emit after it commits. A handler in another plugin that uses `ctx.db` would wait on the transaction's queue while the transaction waits on the handler: deadlock.
- Any RN `<Modal>` or `Alert` renders above the app-lock overlay. Screens that open one must close it when the app locks (`locked` from `useAppLock()`). Sheets are in-tree overlay views (`@/core/ui/sheet`); date/time picker dialogs close on `locked`.
- With app lock on, FLAG_SECURE (expo-screen-capture) blocks screenshots and Recents thumbnails. To check locked states on a device use `uiautomator dump --compressed`, not screencap (a plain dump includes views hidden from accessibility).
- Check DB encryption on device: `adb exec-out run-as app.selfjournal head -c 16 files/SQLite/selfjournal.db | xxd` must NOT start with "SQLite format 3". (The quoted `adb shell … sh -c '…'` form silently prints nothing.)
- Decrypted media only ever exists as in-memory `data:` URIs shown through `<MediaImage>` (expo-image `cachePolicy="none"`). Never write decrypted bytes to disk. Picker/manipulator temp files are deleted right after import.
- `typedRoutes`: after adding a route file, start Metro once (it regenerates `.expo/types/router.d.ts`), then run `tsc`. Until then `tsc` fails on `router.push` to the new route.
- `EventBus.emit` awaits every handler. Recovery emits `recovery.*` from inside its serialized chain and Gamification emits `gamification.*` from inside its queue, so a handler of those must never await a chained Recovery method, `gamificationSettled()` or queued Gamification work (deadlock): enqueue and return.
- The React Compiler is on (`experiments.reactCompiler`): it memoizes on stable objects like `host` or a service. UI that reads mutable host/service state during render must use a hook's return value (e.g. `host.meSections(useEnabledPlugins())`), never call a hook only to re-render and drop its result. Jest doesn't run the compiler, so tests won't catch it. `npx expo lint` does catch what makes the compiler skip a component: keep a latest callback with `useEffectEvent` (not a ref written during render), and pass handlers that touch refs as JSX props, not to a helper function called while rendering.
- Gamification awards are queued: in tests, `await gamificationSettled()` before reading `gamification_awards`.
- Migration ids are `<owner>:NNN` (`core:001`, `habits:001`). Never edit an applied migration; add a new one.

## Adding a plugin
See `CONTRIBUTING.md`.
