# Plan 7b: Canvas decorating kit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The day canvas gets the scrapbook kit: emoji die-cut stickers (a pack plus unlocked achievements), washi tape, vector doodles, GIFs, a handwriting font, and seeded layout variation with an off switch.

**Architecture:**
- **Items:** four new day-item kinds (`sticker`, `tape`, `doodle`, `gif`) in `journal_canvas_items`, with no migration. They are added like `addText`/`addPhoto`: centred on the visible page, on top, then selected. They reuse `ItemNode` for gestures and TalkBack actions.
- **Cross-plugin:** achievement stickers arrive through a new `PluginDefinition.stickers` contribution, read with `ctx.plugins.stickerSources()`, the same pattern as `rewards`/`lifeStats`. GIFs get a raw-bytes path in the media store (`importGif`), so the animation survives.
- **Variation:** a pure seeded PRNG (seed = entry id) inside `arrange`. Nothing extra is stored; untouched frames re-arrange on `load`, and touched ones keep their positions.

**Tech Stack:** Existing (Expo SDK 58, TypeScript, Jest/jest-expo, better-sqlite3 in tests, Gesture Handler 3.3 hooks, Reanimated 4.7, `react-native-svg` 15.16, `expo-image`, `expo-image-picker`, `expo-font`). **One new package:** `@expo-google-fonts/patrick-hand` (Task 10, then a native rebuild).

**Spec:** `docs/superpowers/specs/2026-12-04-canvas-kit-design.md` (every § below refers to it). Parents: `2026-12-03-canvas-design.md` (7a) and `plans/2026-12-03-plan-07a-outcome.md` ("Must do at the start of Plan 7b", K3, K4).

## Decisions in this plan (check these)

| # | Decision | Alternative |
|---|---|---|
| D1 | Default sizes (page units): sticker `w = h = 0.18`; tape `w 0.36, h 0.065`; GIF `w 0.45`, aspect from the GIF. New stickers tilt in −8°…8° and tape in −12°…12° only while variation is on (else 0°). The service takes `opts.random` (default `Math.random`). | Fixed tilt. |
| D2 | Colour names, never hex, in rows. `TapeColor = "rose" \| "sage" \| "sky" \| "butter" \| "lilac" \| "kraft"`; `PenColor = "ink" \| "blue" \| "green" \| "plum" \| "amber"` ("ink" = `colors.canvas.ink`). Both types and the `TAPE_COLORS`/`PEN_COLORS` arrays live in `src/theme/tokens.ts`, so the theme never imports a plugin. Tape is drawn at opacity `0.7`. | Hex in rows. |
| D3 | Doodle: pen sizes `PEN_SIZES = [0.006, 0.012, 0.024]` page units; RDP tolerance `0.002`; at most `MAX_DOODLE_POINTS = 4000` points (x,y pairs) per doodle. The draw layer stops adding points at the cap, and `toDoodle` truncates the last stroke past it. Box = the strokes' bounds padded by half the widest pen; `clampItem` grows a too-small box (aspect kept). | Raster. |
| D4 | GIFs: the media store is the authority. `importGif` checks the `GIF87a`/`GIF89a` magic bytes (else `MediaNotGifError`) and size ≤ `GIF_MAX_BYTES = 8 * 1024 * 1024` (else `MediaTooLargeError`). It always discards the picked file, and takes width/height from the GIF header. The UI maps the two errors to the spec's copy. A separate decrypted-GIF LRU of 4. | Trust the picker's `mimeType`. |
| D5 | A GIF animates only while it overlaps the visible window (the editor passes `visible`, updated when a scroll ends) and Reanimated's `useReducedMotion()` is false. Otherwise it shows `thumb`. The read-only frame view animates (subject to reduce motion). | Always animate. |
| D6 | Stickers contribution: `StickerDef`/`StickerContribution`/`StickerSource` in new `src/core/stickers/types.ts`. Journal lists only `enabled` sources. The tray shows "Earned this day" (`def.day === page day`), then the rest in the source's order (Gamification: newest first). | Event-driven copy into Journal. |
| D7 | Banner line "Added to your sticker tray." shows on `unlock` and `many` banners (not `level`) when `useEnabledPlugins()` includes `"journal"`. A plugin id string, no import. | A directory method. |
| D8 | Pack recents: Journal setting `sticker.recent`, a JSON array of `{ emoji, label }`, most recent first, no duplicate emoji, at most 8. Only pack stickers are remembered. | Shared `emoji.recent`. |
| D9 | Handwriting: family `PatrickHand_400Regular` (Android takes the family from the file name), as `tokens.fontFamily.hand`. Day text notes: `style.hand` (new notes default `true`; a missing `hand` means plain). Linked note slips (field role `note`) are always hand. `estimateTextHeight(…, face)` uses char-width factors `{ app: 0.52, hand: 0.5 }`; Task 10 tunes `hand` on the device. | Runtime `useFonts`. |
| D10 | Variation is on when the Journal setting `variation` isn't `"off"`. `arrange` takes `variation?: boolean` (default false, so existing tests keep the fixed cycles). With it on, it draws from `seededRandom(entry.id)` in item order: photo tilt −4…4, slip tilt −2…2. **Only types that declare `canvas.corners`** also get photo tape (`style.tape`, chance 0.5 per photo) and a title corner sticker (`style.corner`, chance 0.5 per frame). Recovery declares none, so it gets tilts only. | Per-type ids in Journal (forbidden). |
| D11 | `EntryField.unit?: string` (number fields only, 1–6 chars); shown as `"62 h"` on canvas tags and Cards. `EntryTypeDefinition.canvas?: { corners?: string[] }` (1–6 non-empty strings). Both are checked in `validateEntryTypes`. | — |
| D12 | The tape strip over a variation photo: top centre, width `0.4 × photo w`, height `0.06 × page`-scaled like day tape, rotation −6°. A corner sticker is drawn at the title box's top-right, size `0.06` page units. Both are part of the linked item's view, never rows. | Separate rows. |

## Global Constraints

- Android first; no web; no `.web.tsx`. Local-only. **No network calls at run time** (the font is bundled at build time).
- Colours, spacing, radii and fonts only from `src/theme/tokens.ts`; no colour literals in components. **No red**, no alarm styling; "rose" tape is a soft pink.
- Page units only in stored data. Doodle points are stored relative to the item box (0–1). Never store pixels.
- Decrypted GIF bytes only as in-memory `data:` URIs through `<MediaImage>`/`useMediaUri` (`cachePolicy="none"`). Picked files are deleted right after import, success or failure.
- New day items: centred on the visible part of the page, `z` = max + 1, then selected. A day item's delete removes its media after the delete commits (`photo_day`, `gif`).
- Journal never imports Gamification (or any plugin). Cross-plugin data only via `PluginDefinition` contributions, `ctx.plugins`, or the bus.
- Inside `db.transaction(async tx => …)` use only `tx`; notify after commit; `load` never notifies.
- The + sheet's final row order (each task inserts its row in place): Entry, Text note, Photo, Sticker, Washi tape, Doodle, GIF, a divider, then the "Vary layouts a little" switch (Task 12).
- Sheets are in-tree `<Sheet>`s (never nest a vertical ScrollView; a horizontal row is fine). They close when `locked` turns true, and so does draw mode. Use `useChanged`, never `setState` in an effect.
- Gesture Handler 3: a `GestureDetector` keeps the gesture it mounted with; key detectors. New draggable kinds go through `ItemNode`.
- React Compiler: read service state through hook return values; latest callbacks via `useEffectEvent`; `npx expo lint` stays at 0 problems.
- Copy, exactly: "Added to your sticker tray." · "Achievements you unlock show up here." · "That file isn't a GIF. Use Photo for still pictures." · "That GIF is too big for the page (8 MB at most)." · switch "Vary layouts a little" · note choice "Handwritten" / "Plain" · TalkBack: "Sticker, <label>", "Sticker, <title> (<tier>)", "Washi tape, <colour>", "Doodle", "GIF".
- Load the relevant skills before UI work (`expo:expo-animation`, `expo:expo-native-ui`, `expo:expo-design-system`, `expo:expo-ui`) and `superpowers:test-driven-development`. Check expo-image, expo-image-picker, expo-font, Gesture Handler and Reanimated APIs against `node_modules` types and the SDK 58 docs, never from memory.
- Commits: plain conventional commits, **no trailers**. File names kebab-case; tests colocated. Each task ends with `npm test`, `npx tsc --noEmit` and `npx expo lint` clean.

## Review Focus

1. **Gamification is turned off after an achievement sticker was placed.** The sticker still draws from its own row, with its ring and label, and the tray's Achievements tab shows the calm line. Tests: Task 3 ("sticker renders from its row alone") and Task 4 ("no enabled source shows the calm line").
2. **A picked file that isn't a GIF (a renamed JPEG, a PNG) or is over 8 MB.** Refused with the spec's copy, the picked file deleted, no `media` row left. Tests: Task 6 ("not a GIF: discards, no row", "too big: discards, no row") and Task 7 ("not-GIF copy shown").
3. **The app locks, or the day changes, mid-doodle.** Strokes are discarded, page scroll comes back, and nothing is saved. Test: Task 9 ("lock discards strokes", "day change discards strokes").
4. **A doodle row whose body is corrupt or from a future version (`v` ≠ 1).** It draws nothing, is still listed as "Doodle", and can be deleted. Tests: Task 8 (`parseDoodle` null cases) and Task 9 ("corrupt doodle renders empty, deletes").
5. **Variation toggled while one frame has been rearranged by hand.** Untouched frames re-arrange (tape and corners appear or go), and the touched frame's items keep their positions and styles. Test: Task 11 ("variation toggle leaves touched frames alone").

---

## File Structure

```
src/theme/tokens.ts                      # + TapeColor/PenColor, colors.canvas.tape/pen, fontFamily.hand
src/core/media/types.ts, media-store.ts (+test), expo-media.ts, test-media.ts   # isPending, importGif, gif cache, errors
src/core/stickers/types.ts               # StickerDef, StickerContribution, StickerSource (new)
src/core/plugins/types.ts, host.ts (+test)                   # stickers, stickerSources()
src/core/entry-types/types.ts, validate.ts (+test)           # canvas.corners, field unit
src/plugins/gamification/index.ts (+test), screens/unlock-banner.tsx (+test)
src/plugins/journal/entry-types.ts       # units, corners
src/plugins/habits/entry-types.ts        # corners 🌱⭐
src/plugins/journal/pick-images.ts (+test)                   # pickGif
src/plugins/journal/screens/entry-card.tsx, entry-detail-screen.tsx   # units
src/plugins/journal/canvas/
  types.ts                               # kinds, ItemStyle fields
  rng.ts (+test)                         # seededRandom (new, pure)
  doodle.ts (+test)                      # thin, toDoodle, parseDoodle, strokePath (new, pure)
  tape-path.ts (+test)                   # tapePath (new, pure)
  stickers.ts (+test)                    # STICKER_PACK, trayAchievements, recents (new)
  text-size.ts (+test)                   # face factor
  templates.ts (+test), reconcile.ts (+test)                 # variation
  canvas-service.ts (+test)              # addSticker/addTape/addDoodle/addGif, variation, hand
  screens/
    canvas-item-view.tsx                 # dispatch to decor views; hand font; units; photo tape; corner
    decor-views.tsx (+test)              # StickerView, TapeView, DoodleView, GifView (new)
    canvas-page.tsx (+test)              # K3, K4, `visible`
    canvas-nodes.tsx                     # itemLabel for new kinds
    canvas-editor.tsx (+test)            # new add flows, draw mode, visible window
    add-sheet.tsx                        # rows + switch
    sticker-tray.tsx (+test), tape-picker.tsx (+test), draw-layer.tsx (+test)   # new
    note-sheet.tsx (+test)               # Handwritten / Plain
app.json                                 # expo-font plugin
THIRD_PARTY_NOTICES.md                   # Patrick Hand (OFL) (new)
CONTRIBUTING.md                          # stickers contribution, canvas.corners, unit
```

---

### Task 1: The 7a handoff (pending check, K3, K4)

**Files:** Modify `src/core/media/types.ts`, `media-store.ts`, `test-media.ts`, `src/plugins/journal/canvas/canvas-service.ts`, `screens/canvas-page.tsx`. Test: `media-store.test.ts`, `canvas-service.test.ts`, `canvas-page.test.tsx`.

**Interfaces:**
- Produces: `MediaStore.isPending(id: string): Promise<boolean>` (false for an unknown id). `info()` now returns the row's real `mime`.
- Produces: `addPhoto` throws `CanvasInvalidError` unless `isPending(mediaId)`.

- [ ] **Step 1: Write the failing tests.**
  - `media-store.test.ts` "isPending: true after import, false after commit, false for unknown".
  - `canvas-service.test.ts` "addPhoto refuses committed media": import, commit in a transaction, then `expect(addPhoto(day, id, at)).rejects.toBeInstanceOf(CanvasInvalidError)`, the media row still there, and no item inserted.
  - `canvas-page.test.tsx` "frame label hidden from TalkBack": the label `Text` has `importantForAccessibility="no"`. "crop hides the frame label": with `crop`, no label text is rendered.
- [ ] **Step 2: Run** `npx jest src/core/media src/plugins/journal/canvas` and expect the new tests to FAIL.
- [ ] **Step 3: Implement.** `isPending` = `SELECT pending FROM media WHERE id = ?`. `info` selects `mime`. `addPhoto` checks before `insertDayItem`. `FrameView` gets `importantForAccessibility="no"` on the label and a `showLabel` prop, false when `crop`. Mirror `isPending` in `test-media.ts`.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS, 0 problems.
- [ ] **Step 5: Commit** `fix(journal): canvas photos must be pending media; frame label quiet for TalkBack and hidden in the frame view`.

### Task 2: The stickers contribution

**Files:** Create `src/core/stickers/types.ts`. Modify `src/core/plugins/types.ts`, `host.ts`, `src/plugins/gamification/index.ts`, `screens/unlock-banner.tsx`, `CONTRIBUTING.md`. Test: `host.test.ts`, `gamification/index.test.ts`, `unlock-banner.test.tsx`.

**Interfaces:**
- Produces (`src/core/stickers/types.ts`):
  ```ts
  export interface StickerDef { id: string; emoji: string; label: string; tier?: Tier; day?: DayKey }
  export interface StickerContribution { list(ctx: PluginContext): Promise<StickerDef[]> }
  export interface StickerSource { pluginId: string; enabled: boolean; list(): Promise<StickerDef[]> }
  ```
- Produces: `PluginDefinition.stickers?: StickerContribution`; `PluginDirectory.stickerSources(): StickerSource[]` (every plugin with `stickers`, in plugin order, `list` bound to that plugin's context).
- Produces: `gamificationPlugin.stickers`, which maps `unlocks()` (newest first) to `{ id: achievementId, emoji: icon, label: title, tier, day }`. Platinum and quiet unlocks are included.

- [ ] **Step 1: Write the failing tests.**
  - `host.test.ts` "stickerSources lists plugins with stickers, with enabled and a bound list": two fake plugins, one disabled. Expect both listed with the right `enabled`, and `list()` receives that plugin's context.
  - `gamification/index.test.ts` "stickers lists every unlock newest first, quiet and platinum included": seed two unlocks plus a quiet one (`await gamificationSettled()`), call `stickers.list(ctx)`, and expect the ids, emoji, labels, tiers and days in order.
  - `unlock-banner.test.tsx` "unlock banner adds the sticker-tray line while Journal is on", "…not on a level banner", "…not while Journal is off": `getByText("Added to your sticker tray.")` / `queryByText(...)` null.
- [ ] **Step 2: Run** these tests and expect them to FAIL.
- [ ] **Step 3: Implement** as in the Interfaces. The banner reads `useEnabledPlugins()` (D7). The second line is `font.small`, `textMuted`, and is included in the card's `accessibilityLabel`. CONTRIBUTING gets a short "Contributing stickers" section.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(core): stickers contribution; Gamification offers unlocked achievements as stickers`.

### Task 3: Sticker items and the variation setting

**Files:** Modify `canvas/types.ts`, `canvas-service.ts`, `screens/canvas-item-view.tsx`, `screens/canvas-nodes.tsx`. Create `screens/decor-views.tsx`. Test: `canvas-service.test.ts`, `decor-views.test.tsx`, the existing `canvas-nodes` label tests (or add `canvas-nodes.test.ts`).

**Interfaces:**
- Produces: `ItemKind` adds `"sticker" | "tape" | "doodle" | "gif"`. `ItemStyle` adds `label?: string; tier?: Tier; tape?: TapeColor; hand?: boolean; corner?: string`. (`TapeColor` is added to tokens here with only its type and `TAPE_COLORS`; the colour values come in Task 5.)
- Produces (in `canvas/types.ts`): `export interface StickerChoice { emoji: string; label: string; source: string | null; tier?: Tier }`. `CanvasService.addSticker(day: DayKey, s: StickerChoice, at: { x: number; y: number }): Promise<CanvasItem>` writes kind `sticker`, `body` = emoji, `source` = achievement id or null, and `style { label, tier? }`, with size and tilt from D1. It throws `CanvasInvalidError` for a blank emoji or label.
- Produces: `CanvasService.variation(): Promise<boolean>` and `setVariation(on: boolean): Promise<void>` (setting key `variation`, `"on"`/`"off"`, default on; `setVariation` notifies). `createCanvasService` opts gain `random?(): number`.
- Produces: `<StickerView item widthPx />` in `decor-views.tsx`. `CanvasItemView` dispatches `sticker` to it.

- [ ] **Step 1: Write the failing tests.**
  - "addSticker centres an 0.18 square on top, selected-ready": `w`/`h` 0.18, centred on `at`, `z` = max + 1, body 🌸, style `{ label: "Cherry blossom" }`.
  - "addSticker tilts in −8…8 with variation on, 0 with it off": `random: () => 1` gives 8, `() => 0` gives −8, and with `setVariation(false)` it's 0.
  - "addSticker refuses a blank emoji".
  - "variation defaults on; setVariation(false) notifies and persists".
  - `decor-views.test.tsx` "sticker renders from its row alone": an achievement sticker row with `tier: "gold"` renders the emoji and a ring with `borderColor` = `tiers.gold`, with no plugin context mocked.
  - `itemLabel`: "Sticker, Cherry blossom" for a pack sticker; "Sticker, First page (gold)" for a tiered one.
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.** `StickerView`: the emoji `Text` at `fontSize = 0.7 × w × widthPx`, centred in the fixed box, with the die-cut outline (white = `colors.canvas.mat`, shadow = `colors.scrim` at low opacity; the technique is the builder's choice, stacked text shadows or a blurred copy) and, for a tier, a thin ring in `colors.tiers[tier]`. `itemLabel` gains the new kinds (tape, doodle and GIF labels come with their tasks; return the kind's fixed label now so the switch is exhaustive).
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(journal): sticker items and the layout variation setting`.

### Task 4: The sticker tray

**Files:** Create `canvas/stickers.ts` (+test), `screens/sticker-tray.tsx` (+test). Modify `screens/add-sheet.tsx`, `screens/canvas-editor.tsx` (+test).

**Interfaces:**
- Consumes: `ctx.plugins.stickerSources()` (Task 2), `addSticker`/`StickerChoice` (Task 3).
- Produces: `STICKER_PACK: { group: "Nature" | "Food" | "Fun" | "Feelings" | "Symbols"; stickers: { emoji: string; label: string }[] }[]`; `trayAchievements(defs: StickerDef[], day: DayKey): { thisDay: StickerDef[]; earlier: StickerDef[] }`; `readRecentStickers(settings: AppSettings): Promise<{ emoji: string; label: string }[]>`; `rememberSticker(settings, s: { emoji: string; label: string }): Promise<void>` (D8).
- Produces: `<StickerTray visible day onPick={(s: StickerChoice) => void} onClose />`. Its tabs are **Pack** and **Achievements**. It lists achievements from enabled sources only; a source whose `list()` rejects is logged and skipped.

- [ ] **Step 1: Write the failing tests.**
  - `stickers.test.ts`: "pack has 5 groups, 55–65 stickers, unique emoji, every label non-empty"; "trayAchievements puts this day's first, keeps source order"; "rememberSticker dedupes, newest first, caps at 8, survives bad JSON".
  - `sticker-tray.test.tsx`: "Pack tab shows Recent first when there are recents"; "tapping a pack sticker picks it with source null and remembers it"; "Achievements shows 'Earned this day' first, tier rings, picks with source = id and tier"; "no enabled source shows the calm line" (`getByText("Achievements you unlock show up here.")`); "a disabled source's stickers are not listed".
  - `canvas-editor.test.tsx`: "Sticker row opens the tray; a pick adds at the visible centre and selects it"; "lock closes the tray".
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.** The tray is a `<Sheet>`. Tabs are two `PillButton`s (or `@expo/ui` if it fits). Pack groups are wrapped rows of 48dp tappable emoji, each with `accessibilityLabel` = its name. The add sheet gets the row **Sticker** (icon `happy-outline`) after Photo.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(journal): sticker tray with a pack and earned achievements`.

### Task 5: Washi tape

**Files:** Modify `src/theme/tokens.ts`, `canvas-service.ts`, `decor-views.tsx`, `canvas-nodes.tsx`, `add-sheet.tsx`, `canvas-editor.tsx`. Create `canvas/tape-path.ts` (+test), `screens/tape-picker.tsx` (+test).

**Interfaces:**
- Produces: `colors.canvas.tape: Record<TapeColor, string>` (light and dark; calm pastels; dark mode a little deeper so the 0.7 opacity still reads on dark paper).
- Produces: `CanvasService.addTape(day: DayKey, color: TapeColor, at): Promise<CanvasItem>`: kind `tape`, `style { tape: color }`, body/source null, size and tilt from D1. It throws `CanvasInvalidError` for an unknown colour.
- Produces: `tapePath(wPx: number, hPx: number, teeth?: number): string`, a closed SVG path with straight long edges and zig-zag short ends (default 4 teeth per end). `<TapeView item widthPx />`; `<TapePicker visible onPick={(c: TapeColor) => void} onClose />`.

- [ ] **Step 1: Write the failing tests.**
  - "addTape stores the colour name, 0.36 × 0.065, tilt in −12…12 (0 with variation off)"; "addTape refuses an unknown colour".
  - `tape-path.test.ts`: "path starts with M, ends with Z, stays inside 0…w × 0…h, has 2 × teeth points on each short end".
  - `tape-picker.test.tsx`: "six swatches named by colour; a tap picks it".
  - `itemLabel` gives "Washi tape, sage".
  - `canvas-editor.test.tsx`: "Washi tape row opens the picker; a pick adds tape at the centre, selected".
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.** `TapeView` is an `Svg` of the box size: the `tapePath` filled with `colors.canvas.tape[name]` at opacity 0.7, plus a faint stripe `Pattern` in `colors.canvas.mat` at low opacity. The add sheet gets the row **Washi tape** (icon `bandage-outline`).
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(journal): washi tape`.

### Task 6: The GIF path in the media store

**Files:** Modify `src/core/media/types.ts`, `media-store.ts` (+test), `expo-media.ts`, `test-media.ts`.

**Interfaces:**
- Produces: `MediaRecord.mime: "image/jpeg" | "image/gif"`. `MediaStore.importGif(sourceUri: string): Promise<MediaRecord>` (pending until committed). `ImagePrep.readBytes(uri: string): Promise<Uint8Array>`. `export const GIF_MAX_BYTES = 8 * 1024 * 1024`. `export class MediaNotGifError`, `export class MediaTooLargeError`. `export function gifSize(bytes: Uint8Array): { width: number; height: number } | null` (magic `GIF87a`/`GIF89a`, then little-endian u16 at bytes 6 and 8).
- `load(id, "full")` of a GIF returns `data:image/gif;base64,…` and is cached in its own LRU of 4 (D4). `thumb` is the first-frame JPEG made by `prep.prepare(uri, THUMB_MAX_EDGE, THUMB_COMPRESS)`.

- [ ] **Step 1: Write the failing tests** (fake prep/files/cipher as the existing tests do).
  - "importGif stores the original bytes encrypted as full (byte-for-byte after decrypt), a JPEG thumb, mime image/gif, header size, pending".
  - "gifSize reads 87a and 89a headers; null for JPEG bytes and for fewer than 10 bytes".
  - "not a GIF: throws MediaNotGifError, discards the source, no row, no files".
  - "too big: GIF_MAX_BYTES + 1 throws MediaTooLargeError, discards, no row"; "exactly GIF_MAX_BYTES is accepted".
  - "GIF full loads don't evict cached photo fulls" (load 4 photos, then 4 GIFs, and the photos are still cached: no further `files.read`).
  - "sweep removes a stale pending GIF like a photo".
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.** `importGif` mirrors `importImage`'s `importing`/`inFlight`/`finally discard` structure. `expoImagePrep.readBytes` = `new File(uri).bytes()`.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(media): import GIFs as raw encrypted bytes with a still thumbnail`.

### Task 7: GIF items

**Files:** Modify `canvas-service.ts`, `decor-views.tsx`, `canvas-item-view.tsx`, `canvas-page.tsx`, `canvas-nodes.tsx`, `add-sheet.tsx`, `canvas-editor.tsx`, `src/plugins/journal/pick-images.ts` (+test).

**Interfaces:**
- Consumes: `importGif`, `MediaNotGifError`, `MediaTooLargeError`, `isPending` (Tasks 1, 6).
- Produces: `CanvasService.addGif(day, mediaId, at): Promise<CanvasItem>`: pending check, then kind `gif`, `source` = media id, `style {}`, `w 0.45`, aspect from `info`, and the commit in the insert transaction. `removeDayItem` also removes a `gif`'s media after commit.
- Produces: `pickGif(): Promise<string | null>` (`launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 1, legacy: true })`, first asset uri or null).
- Produces: `CanvasPage` prop `visible?: { top: number; bottom: number }` (page units) and `CanvasItemView` prop `animate?: boolean` (default true). `<GifView item widthPx animate />` uses `full` when `animate && !useReducedMotion()`, else `thumb`.
- Copy constants in `canvas-editor.tsx`: `GIF_NOT_GIF_COPY`, `GIF_TOO_BIG_COPY` (exact text in Global Constraints).

- [ ] **Step 1: Write the failing tests.**
  - Service: "addGif commits the media and places a 0.45-wide item with the GIF's aspect"; "addGif refuses committed media"; "removeDayItem of a gif removes its media after commit".
  - `pick-images.test.ts`: "pickGif asks for the legacy picker, no editing, one image; null on cancel".
  - `decor-views.test.tsx`: "GifView loads full when animating"; "…thumb when reduce motion is on" (mock `useReducedMotion`); "…thumb when not animate".
  - `canvas-page.test.tsx`: "only GIFs overlapping `visible` animate".
  - `canvas-editor.test.tsx`: "GIF row: picks, imports, adds and selects"; "not-GIF copy shown" (`importGif` rejects `MediaNotGifError`, so the copy is visible and no item added); "too-big copy shown"; "addGif failure removes the imported media".
  - `itemLabel` gives "GIF".
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.** The editor sets `visible` from `scrollY`/viewport on layout and on `onScrollEndDrag`/`onMomentumScrollEnd` (not every scroll frame). The calm line reuses the existing photo-note slot. The add sheet gets the row **GIF** (icon `film-outline`).
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(journal): GIFs on the canvas, still when off screen or with reduced motion`.

### Task 8: Doodle data

**Files:** Modify `src/theme/tokens.ts`, `canvas-service.ts` (+test). Create `canvas/doodle.ts` (+test).

**Interfaces:**
- Produces: `colors.canvas.pen: Record<Exclude<PenColor, "ink">, string>` (light and dark) and `penColor(colors: ColorTokens, name: PenColor): string` in tokens.
- Produces (`doodle.ts`):
  ```ts
  export interface DrawnStroke { pen: PenColor; width: number; pts: number[] } // page coords, width in page units
  export interface DoodleBody { v: 1; strokes: { pen: PenColor; size: number; pts: number[] }[] } // pts 0–1 of the box, size relative to box width
  export const PEN_SIZES: readonly number[]; export const DOODLE_TOLERANCE = 0.002; export const MAX_DOODLE_POINTS = 4000;
  export function thin(pts: number[], tolerance: number): number[];          // Ramer–Douglas–Peucker, keeps ends
  export function toDoodle(strokes: DrawnStroke[]): { box: Rect; body: DoodleBody } | null; // null when no points
  export function parseDoodle(body: string | null): DoodleBody | null;      // null unless v === 1 and well-formed
  export function strokePath(pts: number[], wPx: number, hPx: number): string; // quadratic-midpoint smoothing; one point = a dot
  ```
- Produces: `CanvasService.addDoodle(day: DayKey, strokes: DrawnStroke[]): Promise<CanvasItem | null>` places the item at `toDoodle`'s box (through `clampItem`), on top, rotation 0, body = `JSON.stringify(body)`. It returns null, adding nothing, when `toDoodle` is null.

- [ ] **Step 1: Write the failing tests.**
  - `thin`: "a straight line keeps its two ends"; "a corner beyond tolerance is kept"; "2 points or fewer are returned as is".
  - `toDoodle`: "box is the bounds padded by half the widest pen, points 0–1 inside it, size = width / box w"; "null for no strokes or only empty strokes"; "total points capped at MAX_DOODLE_POINTS".
  - `parseDoodle`: "round-trips toDoodle's body"; "null for bad JSON, v 2, a stroke with an odd number of coordinates, an unknown pen".
  - `strokePath`: "starts with M at the first point scaled to px"; "a single point draws a dot path".
  - Service: "addDoodle stores the box and body, on top"; "addDoodle with no points adds nothing and doesn't notify".
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement** (all pure in `doodle.ts`).
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(journal): doodle strokes as normalised vector data`.

### Task 9: Draw mode and doodle rendering

**Files:** Create `screens/draw-layer.tsx` (+test). Modify `decor-views.tsx`, `canvas-nodes.tsx`, `add-sheet.tsx`, `canvas-editor.tsx` (+test).

**Interfaces:**
- Consumes: `DrawnStroke`, `PEN_SIZES`, `MAX_DOODLE_POINTS`, `strokePath`, `parseDoodle`, `addDoodle`, `penColor` (Task 8).
- Produces: `<DrawLayer widthPx topUnits onDone={(strokes: DrawnStroke[]) => void} onCancel />`. It's an absolute layer over the visible page. A one-finger pan (`usePanGesture`, `minDistance: 0`) draws in page coordinates (`x / widthPx`, `topUnits + y / widthPx`). The bottom toolbar has 5 ink swatches (named for TalkBack), 3 pen sizes, **Undo** (last stroke), **Cancel** and **Done**. Points stop being added at `MAX_DOODLE_POINTS`.
- Produces: `<DoodleView item widthPx />`: an `Svg` of the box with one `Path` per stroke (`strokeLinecap`/`strokeLinejoin` round, width `size × w × widthPx`, colour `penColor`). It draws nothing when `parseDoodle` is null.

- [ ] **Step 1: Write the failing tests.**
  - `draw-layer.test.tsx` (gestures via `fireGestureHandler`): "a pan becomes one stroke in page units with the chosen pen and size"; "Undo drops the last stroke"; "Done hands the strokes over; Cancel hands nothing".
  - `canvas-editor.test.tsx`: "Doodle row enters draw mode and turns page scroll off"; "Done adds the doodle and selects it"; "Done with no strokes adds nothing and leaves draw mode"; "lock discards strokes" (enter, draw, lock: no `addDoodle`, draw mode gone, scroll enabled); "day change discards strokes".
  - `decor-views.test.tsx`: "doodle renders a path per stroke with the pen colour"; "corrupt doodle renders empty, deletes" (a body of `"{"` renders no Path, `itemLabel` gives "Doodle", and the selection bar's Delete removes it).
  - The **Doodle** row has `accessibilityHint` "Draws with one finger. It can't be used with TalkBack."
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.** Keep the in-progress stroke off React state per move (a ref plus a once-per-frame redraw, or a Reanimated shared value), so drawing feels immediate. The editor: `drawing` state; `if (useChanged(locked) && locked) setDrawing(false)`; the same on `useChanged(day)`; `scrollEnabled` false while drawing; the + button and the selection bar are hidden while drawing.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(journal): doodle draw mode`.

### Task 10: The handwriting font

**Files:** `package.json` (via `npx expo install @expo-google-fonts/patrick-hand`), `app.json`, `src/theme/tokens.ts`, `use-theme.ts`, `canvas/text-size.ts` (+test), `templates.ts` (+test), `canvas-service.ts` (+test), `canvas-item-view.tsx`, `note-sheet.tsx` (+test), `canvas-editor.tsx`, `selection-bar.tsx`. Create `THIRD_PARTY_NOTICES.md`.

**Interfaces:**
- Produces: `tokens.fontFamily = { hand: "PatrickHand_400Regular" }`, exposed by `useTheme()` as `fontFamily`.
- Produces: `estimateTextHeight(text, w, font, slip, face: "app" | "hand" = "app")` (D9).
- Changes: `addText(day, body, at, hand = true)` stores `style.hand`; `editText(id, body, hand?: boolean)` updates `style.hand` when given. `NoteSheet` props gain `initialHand?: boolean` (default true for a new note) and `onSave(body: string, hand: boolean)`.

- [ ] **Step 1: Write the failing tests.**
  - `text-size.test.ts`: "hand face uses its own char width".
  - `templates.test.ts`: "note slips are estimated in the hand face".
  - Service: "addText defaults to hand"; "addText(…, false) is plain"; "editText switches hand"; "an old note without hand stays plain" (a row with `style { role: "note", tint: "sand" }` renders with no `fontFamily`).
  - `note-sheet.test.tsx`: "Handwritten selected for a new note; Plain chosen is saved as false"; "editing keeps the note's own choice".
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.** Install the package. Confirm the `.ttf` path under `node_modules/@expo-google-fonts/patrick-hand/`. Add `["expo-font", { "fonts": ["<that path>"] }]` to `app.json` plugins. The slip text for a note role, and for a day note with `hand`, sets `fontFamily: fontFamily.hand`. `THIRD_PARTY_NOTICES.md` lists Patrick Hand: SIL Open Font License 1.1, copyright holder from the package's licence file, with the licence text included.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Then `npx expo prebuild --clean && npx expo run:android` (Metro on 8082, no `CI=1`). Check that a day note renders in Patrick Hand, then tune `hand` in `CHAR_WIDTH` so the estimate is within about one line of the measured height.
- [ ] **Step 5: Commit** `feat(journal): handwriting font for canvas notes`.

### Task 11: Variation, corners and units (data)

**Files:** Create `canvas/rng.ts` (+test). Modify `src/core/entry-types/types.ts`, `validate.ts` (+test), `src/plugins/journal/entry-types.ts`, `src/plugins/habits/entry-types.ts`, `canvas/templates.ts` (+test), `reconcile.ts` (+test), `canvas-service.ts` (+test), `CONTRIBUTING.md`.

**Interfaces:**
- Produces: `seededRandom(seed: string): () => number` (FNV-1a hash into mulberry32; values in [0, 1)).
- Produces: `EntryField.unit?: string`; `EntryTypeDefinition.canvas?: { corners?: string[] }` (D11).
- Changes: `ArrangeInput.variation?: boolean`; `ReconcileInput.variation: boolean`; `load` reads `variation()` and passes it through.
- Data: Journal `journal.game` `hours` gets `unit: "h"`. Corners: day `["🌤️", "✨"]`, game `["🎮", "⭐", "🏆"]`, cooked `["🍳", "🧁", "🍋"]`, outing `["📍", "🌿", "☀️"]`, feelings `["💭", "🌱"]`, `habits.win` `["🌱", "⭐"]`. Recovery types: none.

- [ ] **Step 1: Write the failing tests.**
  - `rng.test.ts`: "same seed gives the same sequence"; "different seeds differ"; "values in [0, 1)".
  - `validate.test.ts`: "unit only on number fields, 1–6 chars"; "corners 1–6 non-empty strings"; "Journal's and Habits' types pass".
  - `templates.test.ts`: "variation off keeps the fixed cycles" (the existing expectations unchanged); "variation on: photo tilts within ±4, slip tilts within ±2, same entry gives the same layout, two entries differ"; "a type with corners gets tape and corners per the seed; a type without (Recovery's slip) gets neither".
  - `reconcile.test.ts`: "variation toggle leaves touched frames alone" (one untouched and one touched frame: toggling changes the untouched frame's tilts, tape and corner, while the touched frame's items keep position and style); "turning variation off removes tape and corners from untouched frames".
  - Service: "load passes the variation setting" (set off, load, and the tilts equal the fixed cycle).
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement** D10 exactly, drawing in a fixed order: for each item as `arrange` places it, the photo draws tilt, then tape chance, then tape colour; the note slip draws its tilt; the title draws the corner chance, then the corner pick. Existing `canvas-service` tests that pin tilts set variation off. CONTRIBUTING documents `canvas.corners` and `unit`.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(journal): seeded layout variation, corner stickers by type, number units`.

### Task 12: Variation on screen and the switch

**Files:** Modify `canvas-item-view.tsx`, `decor-views.tsx` (+test), `canvas-page.tsx`, `add-sheet.tsx`, `canvas-editor.tsx` (+test), `src/plugins/journal/screens/entry-card.tsx`, `entry-detail-screen.tsx` (+tests).

**Interfaces:**
- Consumes: `style.tape`, `style.corner` (Task 11), `TapeView`'s drawing (Task 5), `variation()`/`setVariation()` (Task 3).
- Produces: `CanvasItemView` prop `unit?: string` (the page passes it from `host.entryType(typeId)?.fields`). `AddSheet` props gain `variation: boolean` and `onVariation(on: boolean)`.

- [ ] **Step 1: Write the failing tests.**
  - "a photo with style.tape draws a tape strip at its top" (D12); "a title with style.corner draws the emoji, hidden from TalkBack".
  - "a tag shows its unit: 62 h"; "no unit shows the bare number"; Cards and entry detail show "62 h".
  - `canvas-editor.test.tsx`: "the switch reads the setting and toggles it; the page reloads" (`Switch` with `accessibilityLabel` "Vary layouts a little").
- [ ] **Step 2: Run** and expect FAIL.
- [ ] **Step 3: Implement.** Reuse `TapeView`'s drawing through a shared `<TapeStrip color wPx hPx />` exported from `decor-views.tsx`. Follow `feeds-screen.tsx`'s `Switch` usage for the row.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit && npx expo lint`. Expect PASS.
- [ ] **Step 5: Commit** `feat(journal): photo tape, corner stickers and units on the page; variation switch`.

### Task 13: Device check and outcome

**Files:** Create `docs/superpowers/plans/2026-12-04-plan-07b-outcome.md`.

- [ ] **Step 1:** `npx expo prebuild --clean && npx expo run:android` on `Medium_Phone`, Metro on 8082 without `CI=1`.
- [ ] **Step 2:** Walk the spec's §7 list and record each result: die-cut look in light and dark; tape translucency over a photo; drawing feels immediate with no page scroll; a doodle pinched ×2 stays sharp; a GIF animates, stops with "Remove animations", and a 4-GIF page scrolls smoothly; the font renders and fits its measured box; variation on vs off on the same entry; an achievement unlocked before 7b is in the tray; locking during draw mode discards strokes; TalkBack labels for each new kind (`uiautomator dump --compressed`). Check DB encryption (`head -c 16 … | xxd`). Check that no decrypted GIF is under `files/` or `cache/` (`run-as app.selfjournal ls -R`).
- [ ] **Step 3:** Fix what fails, each fix with a test where Jest can see it, in its own commit.
- [ ] **Step 4:** Write the outcome doc: decisions taken, deferred list, real-phone-only checks (K1 again, GIF memory on a mid-range phone), and Plan 8 prerequisites.
- [ ] **Step 5: Commit** `docs: Plan 7b outcome`.
