# Contributing

SelfJournal is local-only and plugin-based. Features live in plugins under `src/plugins/<id>/`. Read `CLAUDE.md` for the project rules (Android first, no network, no telemetry, theme tokens only).

## Setup
`npm install`, `npm test`, `npx tsc --noEmit`, then `npx expo run:android` for a dev build. Install Expo packages with `npx expo install <pkg>`.

## Adding a plugin
1. Create `src/plugins/<id>/index.ts` exporting a `PluginDefinition` (`id`, `name`, `description`, `icon`, optional `migrations`, `tab`, `reminder`, `activate`). Tab routes are fixed files, so a plugin that needs a new tab also needs a small core edit: append the route to `TAB_ROUTES` in `src/core/plugins/tab-routes.ts` and add `src/app/(tabs)/<route>.tsx` (a test enforces that every route has a file).
2. Add it to `ALL_PLUGINS` in `src/plugins/index.ts`.
3. Put its tables in `migrations` with ids `<id>:NNN` (e.g. `notes:001`). Migrations always run, even when the plugin is turned off; turning a plugin off keeps its data. Never edit an applied migration.
4. Declare events by augmenting `AppEvents` with `declare module "@/core/events/types"`.
5. `activate(ctx)` receives `ctx = { pluginId, db, bus, settings, media, plugins }` (`plugins` is a read-only directory of the others' reward sources; `plugins.subscribe` calls back once start has activated every enabled plugin and after any plugin is turned on or off). `ctx.settings` is private to the plugin (keys are stored under `plugin.<id>.`). Subscribe with `ctx.bus.on(...)`: the host drops every subscription automatically when the plugin is turned off, and a plugin that is off cannot subscribe or emit. A returned cleanup is only for other resources (timers, listeners); you don't need one for bus subscriptions.
6. Never import another plugin. Talk to other plugins only through `EventBus`.
7. Inside `db.transaction(async tx => …)` use only `tx`, never the outer `db`. Never emit or await events inside `db.transaction`; emit after it commits (another plugin's handler using `ctx.db` would deadlock). `emit` awaits every handler: a handler must never await work queued behind the emitter (Recovery's serialized chain, Gamification's queue); enqueue it and return.
8. Colours, spacing, radii and fonts come from `src/theme/tokens.ts`. Add colocated `*.test.ts(x)` tests.

## Contributing entry types
A plugin can add journal entry types with `PluginDefinition.entryTypes`; Journal lists them without importing your plugin.
- `id` must be `<pluginId>.<name>` (e.g. `habits.win`). The host rejects other prefixes, duplicate ids, duplicate field keys, and a `titleField` that isn't a `text` field.
- `fields`: `{ key, label, kind, required?, placeholder? }` where `kind` is `text`, `longText`, `number` or `rating`. Keep validation copy calm.
- `photos: true` shows the photo picker. `titleField` names the `text` field used as the card title.
- `card: { variant: "cover" | "note", tint }`: `cover` shows the first photo big, `note` is text-only; `tint` is one of `sky`, `sage`, `peach`, `lilac`, `sand`, `mint`.
- `templateId` is the canvas template id (used by the future Canvas view); pick a stable short string.
- `canvas: { corners }` (optional, 1-6 non-empty strings, usually emoji): opts the type in to a corner sticker on its title and washi tape on its photos in the canvas, picked per entry when layout variation is on. Types without it get tilts only.
- `unit` on a `number` field (optional, 1-6 chars, e.g. `"h"`): shown after the value, as "62 h".
- Entries of a type still list, open and delete if your plugin is later turned off.
- `startRoute` (optional): when the user picks your type in Journal's type picker, Journal pushes `{ pathname: startRoute, params: { day, typeId } }` instead of its editor. Use it when your plugin must ask something first (Habits' `habits.win` opens `/habits/win`, a picker of today's done habits; both Recovery types open `/recovery/pick`, which reads `typeId` to know which editor to hand off to), then hand off to the editor with `newEntryHref`. A route that serves one type can ignore `typeId`.

## Contributing rewards
A plugin can add XP and achievements with `PluginDefinition.rewards` (`RewardsContribution`, `src/core/rewards/types.ts`); Gamification lists them through `ctx.plugins.rewardSources()` without importing your plugin. The host validates them like entry types.
- `xp`: `xpRule({ id, event, xp, key, day?, dailyCap?, pastDays? })`. `id` is `<pluginId>.<name>`; `xp` a positive integer. `key(payload)` must be unique per action within the rule (`${habitId}:${day}`): the award is stored once per key, so a re-sent event pays nothing new. `day(payload)` is the day the action belongs to (default: today). `pastDays: 7` pays only if that day is today or one of the 6 before. `dailyCap` limits awards of the rule per `day`.
- `achievements`: `{ id, title, description, icon (one emoji), tier (bronze | silver | gold), hidden?, measure, target }`. `id` is `<pluginId>.<name>`, never `<pluginId>.platinum` (the host adds platinum itself). Unlocked when the best value of `measure` reaches `target` (a positive integer). No achievements that need another plugin's data.
- `measure(ctx)` returns `{ [measureName]: number }`. Read only your own tables. Values are best-so-far: a lower number later never takes anything back. `recheckOn` lists the events after which Gamification re-runs `measure`.
- `platinum: { title, description, icon }` (optional) names the plugin's platinum trophy, earned with all its non-hidden achievements.
- `quiet: true` (optional): your unlocks (platinum too) still count, give XP, emit `gamification.unlocked` and show in the trophy case, but never as a banner. Life stats uses it (no rank-up banners).
- Things only ever go up: never delete or lower anything in response to an untick, slip or deletion.

## Contributing stickers
A plugin can offer stickers for the Journal canvas with `PluginDefinition.stickers` (`StickerContribution`, `src/core/stickers/types.ts`); Journal lists them through `ctx.plugins.stickerSources()` (enabled sources only) without importing your plugin.
- `list(ctx)` returns `{ id, emoji, label, tier?, day? }` items, in the order the tray should show them. `day` is when it was earned; the tray lists that day's first. Read only your own tables.

## Contributing Life stats actions
A plugin can feed Life stats with `PluginDefinition.lifeStats` (`LifeStatsContribution`, `src/core/lifestats/types.ts`); Life stats lists them through `ctx.plugins.lifeStatsSources()` without importing your plugin. The host validates them like rewards.
- `actions`: `statAction({ id, event, points, target, key, day })`. `id` is `<pluginId>.<name>`; `points` a positive integer. `target(payload)` names what the action is about (a habit id). `day(payload)` is the day it belongs to.
- The gain key is `"<actionId>:<key(payload)>"`: a gain is stored once per key (per mapped stat), so a re-sent event or an untick and re-tick pays nothing new. Make `key` unique per action (`${habitId}:${day}`).
- `targets(ctx)` returns the items users can map to stats: `{ actionId, id, label, emoji, hint?, archived? }`. Read only your own tables.
- `hint` (`discipline | body | mind | heart | craft`) is the stat a target is suggested for. `suggestOn` lists events (a new habit) after which Life stats looks for unseen targets to suggest. A target Life stats has already seen is never suggested again, so a mapping the user cleared stays cleared.
- Never take points away: don't delete or lower anything on an untick, slip, archive or deletion. Only time lowers a stat.

## Me sections and overlays
- `meSection: { order, component }` puts a section on the Me screen while the plugin is on (sorted by `order`, then plugin order). `component` takes no props; read what it needs from the app hooks.
- `overlay: Component` renders once above the app, inside the lock gate, while the plugin is on (Gamification's celebration banner). Use it for transient UI; no `Modal`.
- The host only lists them: `host.meSections(ids)` and `host.overlays(ids)`, called with `useEnabledPlugins()`'s value (the React Compiler memoizes on that value, so the list follows a plugin's switch).

## Entry links and the `/journal/edit` contract
`src/core/entry-links.ts` is the only way another plugin starts a journal entry. Never build `/journal/edit` params by hand.
- `router.push(newEntryHref({ typeId, day, prefill?, link?, prompt?, returnTo? }))`:
  - `prefill`: initial raw field values by field key (e.g. `{ habit: "Piano" }`).
  - `link`: an `EntryLink` `{ pluginId, refId, label, emoji }` saved with the entry. Journal shows it as a chip (`emoji label`) on the card and in the detail view. `label`/`emoji` are a snapshot.
  - `prompt`: the placeholder of the type's first `longText` field.
  - `returnTo`: where the editor goes after saving a new entry (`router.dismissTo`); defaults to `/`.
- `prefill` and `link` travel as JSON strings. `parseNewEntryParams` drops a malformed optional param (never throws) and returns `null` without `typeId` or `day`.
- Rename your item → emit `entryLink.labelChanged` `{ pluginId, refId, label, emoji }` after your write commits; Journal refreshes every matching chip. Journal only listens while it is on, and the event isn't replayed: an item renamed while Journal is off keeps its old chip label (name and emoji) after Journal is back on.
- Journal emits `journal.entryCreated` and `journal.entryDeleted` (after commit), each with the entry's `links`. Keep your own index of linked entries from these events (Habits: `habit_entry_links`). An entry deleted while your plugin was off leaves a stale index row: handle a missing entry calmly.
- Journal may be off. Check `useEnabledPlugins().includes("journal")` and offer nothing journal-related (no prompts, no "Write about…") when it is.
- `routeHref(pathname, params?)` is the single cast for plugin-chosen strings (`returnTo`, `startRoute`) that typed routes can't check.

## Shared core helpers
Use these instead of copying them into a plugin:
- `@/core/days/days`: `DayKey` ("YYYY-MM-DD", local), `dayKey`, `shiftDay`, `weekday` (1 = Monday), `weekStart` (Monday), `daysBetween`, `addMonths` (clamps to month end), `dayLabel`. All calendar arithmetic is DST-safe. `@/core/days/use-today`: `useToday()` re-reads the day on focus and when the app returns, so screens follow midnight.
- `@/core/notifications/notifier`: `expoNotifier` (`permission`, `request`, `scheduleDaily`, `scheduleAt`, `scheduleManyAt`, `scheduledIds`, `cancel`, `cancelByPrefix`). Prefix every id with your plugin id (`habits.…`) so `cancelByPrefix` never touches another plugin's. Cancel your notifications in `activate`'s cleanup and re-plan on activate. Put `data: { url: "/your-route" }` in the content to open that route on tap (`use-notification-routes.ts`, already in the root layout). Text stays generic: never name a habit or behaviour. Android allows 500 alarms per app; Habits caps itself at 400.
- `@/core/notifications/apply-plan`: to keep many reminders in step, call `applyPlan(n, prefix, items, content)`. It reads `scheduledIds(prefix)`, cancels the ids no longer planned and schedules the missing ones in one batch; never cancel everything and re-add it. `applyPlan` keeps any id that is already scheduled, so an id must encode everything that changes the alarm, the day and the time (`habits.<day>.<hhmm>`, `recovery.<day>.<hhmm>`). Habits and Recovery both use it.
- `reminder` on `PluginDefinition` (a `ReminderContribution`: `{ title, note, defaults, sync(ctx) }`): lists your reminder on the core Settings › Reminders screen while the plugin is on. The screen stores the switch and time in your scoped settings (`reminder.enabled`, `reminder.time`; read them with `readReminderSetting(ctx.settings, defaults)` from `@/core/notifications/reminder-setting`), then calls `sync(ctx)`, which must re-plan or cancel your notifications from those values. `askOnce(settings, notifier, runPrompt)` in the same file asks for notification permission once.
- `@/core/ui/inline-confirm`: `<InlineConfirm>` for in-tree confirmations.
- `@/core/ui/sheet`: `<Sheet>` (in-tree bottom sheet; pass `insetBottom` on a stack screen) and `sheetBehindProps(open)` for the content behind it, so TalkBack skips it while the sheet is open. `@/core/ui/pill-button`: `<PillButton>` (`filled`, `outline`, `quiet`). `@/core/ui/emoji-sheet`: `<EmojiSheet>` with your own `shortcuts` and your scoped `settings` for recents; `@/core/emoji`: `lastEmoji`. `@/core/ui/date-dialog`: helpers for the Material date dialog's UTC days.
- `@/core/days/format`: `shortDate` ("Nov 3", year when not this year). `@/core/messages/pick`: `pickIndex` for varied copy that never repeats the last line. `@/core/locale`: `currencySymbol()` from the device locale (never hard-code ₹ or $).

## Plugin screens and routes
Put screens in `src/plugins/<id>/screens/` (with colocated tests). Add a thin route file in `src/app/` that only imports and renders the screen, and register it in `src/app/_layout.tsx`. After adding a route, start Metro once so `typedRoutes` regenerates `.expo/types/router.d.ts`. Don't use RN `<Modal>` or `Alert` for confirmations or sheets (they render above the lock overlay); use in-tree views (`<InlineConfirm>`, `<Sheet>`). Native date/time picker dialogs must close when `useAppLock().locked` turns true.

## Using `ctx.media`
`ctx.media` is the shared encrypted photo store.
1. `const rec = await ctx.media.importImage(uri)` downscales, encrypts and stores the image and deletes the picker's temp file. It stays `pending` until committed.
2. Inside your own transaction, with `tx`: `await ctx.media.commit(tx, [rec.id])` and write the row that references `rec.id`.
3. After the commit, call `ctx.media.remove(ids)` for photos you dropped or deleted. If the user abandons the screen, remove the imported ids; anything left pending is removed by the boot sweep on a launch at least 24 h later.
4. Show photos with `<MediaImage>` from `@/core/media/media-image`. Never write decrypted bytes to disk. A missing photo rejects with `MediaUnavailableError`; show a calm placeholder.

### Example
```ts
import type { PluginDefinition } from "@/core/plugins/types";

declare module "@/core/events/types" {
  interface AppEvents {
    "notes.saved": { id: number };
  }
}

export const notesPlugin: PluginDefinition = {
  id: "notes",
  name: "Notes",
  description: "Quick notes. Nothing here ever resets.",
  icon: "document-text",
  migrations: [{ id: "notes:001", up: "CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL);" }],
  activate({ db, bus }) {
    bus.on("notes.saved", async ({ id }) => {
      await db.run("UPDATE notes SET body = trim(body) WHERE id = ?", [id]);
    });
  },
};
```

## Tone rules
- No streaks that reset. Progress only adds up.
- No shaming or guilt copy. Missed days are neutral.
- No red or alarm styling.
- Notifications use generic text and never name a habit or behaviour.

## Pull requests
Run `npm test` and `npx tsc --noEmit` first. Keep changes small and focused; no network calls, analytics or telemetry.
