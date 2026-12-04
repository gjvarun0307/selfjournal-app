# Canvas decorating kit: design (Plan 7b)

*Date: 2026-12-04 · Status: approved by the user 2026-12-04 (every [Claude's call] accepted). The user chose emoji die-cut stickers for now (drawn sticker art comes in a later version) and vector-stroke doodles. Everything marked **[Claude's call]** is open to correction.*
*Parent specs: `2026-11-11-selfjournal-app-design.md` §6.3 (canvas items), §6.6 (avoiding sameness), §6.7 (stickers), §9 (achievement stickers); `2026-12-03-canvas-design.md` (7a: page units, items, frames, the + sheet). Handoff: `plans/2026-12-03-plan-07a-outcome.md` ("Must do at the start of Plan 7b", K1–K4).*

## 1. Intent

7a made the day's page: frames for entries, text notes and photos you can move, twist, resize and layer. 7b is the fun part, the things that make a page feel like a scrapbook rather than a form: stickers, washi tape, doodles, GIFs, a handwriting font, and small random differences so two "Game cleared" pages don't look stamped from one mould. Achievement stickers tie the trophy case to the journal: something you earned can go on the page of the day you earned it.

Success: decorating a page is quick and playful, works the same as 7a's items (tap to select, then drag, pinch, twist), looks right in light and dark, and stays private and offline.

**Goals**
- Four new day-item kinds: `sticker`, `tape`, `doodle`, `gif`, all added from the canvas's + sheet.
- A sticker tray with a built-in emoji pack and the user's unlocked achievements.
- A bundled handwriting font for canvas text.
- Seeded random variation in templates (tilt, tint, tape, a corner sticker), with a switch to turn it off.
- The 7a handoff's must-dos (pending-media check, GIF storage) and its two cheap TalkBack fixes (K3, K4).

**Non-goals (7b)**: drawn sticker art (a later version); re-editing a doodle's strokes after Done (delete and redraw); an eraser (undo last stroke only); online GIF search; video; undo history for the page; multi-select; per-day paper styles.

**Anti-goals**: anything that needs the network at run time; decrypted GIF or doodle data on disk; hard-coded colours (every colour is a token); copy or styling that shames (no red); a GIF page that stutters or runs the phone hot.

## 2. Constraints (from CLAUDE.md and 7a)

- Items live in `journal_canvas_items`, in page units (page width = 1). `kind` and `style` take new values with no migration (7a design §Data).
- New day items are added like `addText` / `addPhoto`: centred on the visible part of the page, on top (`z` max + 1), then selected.
- Draggable kinds reuse `ItemNode` (keyed `GestureDetector`s; Gesture Handler 3 gotcha).
- Journal never imports Gamification. Cross-plugin data goes through a `PluginDefinition` contribution read via `ctx.plugins`, or the event bus.
- Photos and GIFs go through the encrypted media store; decrypted bytes exist only as in-memory `data:` URIs.
- Sheets are in-tree `<Sheet>`s and close when the app locks.

## 3. Approaches considered

**Doodles** (the one choice with real alternatives; the user picked 1):
1. **Vector strokes** (chosen). Each stroke is a list of points stored in the item's `body` as JSON, drawn with `react-native-svg` (already installed). One drawing session = one item that moves, rotates, resizes and layers like the others. Sharp at any size, tiny to store, testable in Jest.
2. Raster image in the media store. Simple to render but blurry when enlarged, can't follow the theme's ink colour, and adds an encrypted file per doodle.
3. React Native Skia. Smoothest ink, but a large new native dependency, a bigger APK, and awkward to test.

**Stickers**: the user chose emoji with a die-cut look now (A) over drawn sticker art (B, later).

The rest had one sensible way each, described below.

## 4. Design

### 4.1 Before anything new (handoff must-dos)

- **`addPhoto` checks the media is pending** (inserted by this session's import, not committed yet). Otherwise a caller passing an entry's photo id would let `removeDayItem` delete that entry's photo. A committed id throws `CanvasInvalidError`.
- **K4:** the frame label `Text` in `FrameView` gets `importantForAccessibility="no"` (the frame's hit view already says "Frame, <name>").
- **K3:** with `crop` (the frame view), the frame's own label isn't drawn (the screen title names the entry).

### 4.2 The + sheet

Rows, in order: Entry, Text note, Photo, **Sticker**, **Washi tape**, **Doodle**, **GIF**, then a divider and a switch row **"Vary layouts a little"** (the variation setting, §4.8) **[Claude's call: the setting lives where it matters; there is no Journal settings screen today]**.

### 4.3 Stickers

- **Tray:** a `<Sheet>` with two tabs, **Pack** and **Achievements**. Tapping a sticker adds it and closes the tray.
- **Pack [Claude's call]:** about 60 curated emoji in 5 groups (Nature, Food, Fun, Feelings, Symbols), each with a plain English name for TalkBack, plus a "Recent" row at the top (the last 8 used, kept in Journal's settings like `EmojiSheet`'s recents). The pack is a data file (`canvas/sticker-pack.ts`), so drawn art can replace or join it later.
- **Achievements:** every unlocked achievement (platinum included, and the quiet ones such as Life stats' rank trophies **[Claude's call]**: they are earned trophies; they just arrive without a banner), newest first, with those unlocked on the page's day first under "Earned this day". Each shows its emoji with a ring in its tier colour (`tiers` tokens). Locked achievements are never shown. **[Claude's call]** An achievement sticker can go on any day's page, not only the day it was earned (this supersedes the parent spec §9's "to place on that day's canvas"); the earned day only sorts it first. If Gamification is off or nothing is unlocked, the tab shows one calm line ("Achievements you unlock show up here.").
- **How Journal gets them [Claude's call]:** a new optional `PluginDefinition.stickers` contribution, read through `ctx.plugins.stickerSources()` (the same pattern as `rewards` and `lifeStats`):
  ```ts
  interface StickerDef { id: string; emoji: string; label: string; tier?: Tier; day?: DayKey }
  interface StickerContribution { list(ctx: PluginContext): Promise<StickerDef[]> }
  ```
  Gamification contributes its unlocked achievements (id = achievement id, label = title, tier, day = unlock day) read from its award log, so unlocks from before 7b are there too. Only enabled plugins' sources are listed.
- **Item:** kind `sticker`, `body` = the emoji, `source` = the achievement id or NULL for the pack, `style` = `{ label, tier? }`. The row is self-contained, so a placed sticker still draws if Gamification is later turned off. Default size `w = h = 0.18`, aspect kept.
- **Look (die-cut):** the emoji drawn at `0.8 × w × widthPx`, with a white outline and a soft drop shadow so it reads as a cut-out sticker on the paper. Achievement stickers add a thin ring in the tier colour. **[Builder]** the outline technique (stacked text shadows or a white blurred copy behind the glyph); check on the device in light and dark.
- **Unlock banner [Claude's call]:** Gamification's unlock banner gets a second line, "Added to your sticker tray.", when Journal is enabled (the banner reads the plugin directory; no import). Quiet unlocks still get no banner.

### 4.4 Washi tape

- **Item:** kind `tape`, `style` = `{ tape: <colour name> }`. Default `w 0.36`, `h 0.065`, rotation a random −12°…12° (0° with variation off).
- **Colours [Claude's call]:** 6 new tokens under `colors.canvas.tape` (e.g. rose, sage, sky, butter, lilac, kraft), light and dark, drawn at about 70% opacity so what's under the tape shows through. Rows store the colour *name*, never a hex.
- **Look:** a strip with straight long edges and torn (zig-zag) short ends, drawn with `react-native-svg`, with a faint stripe or dot pattern.
- Picking: tapping **Washi tape** opens a small row of the 6 colours; a tap adds a strip.
- **[Claude's call]** Tape resizes with aspect kept, like every item (7a's pinch). A long thin strip is made by pinching it longer. If that feels wrong on the device, a later change can free the aspect for tape.

### 4.5 Doodles

- **Draw mode:** **Doodle** in the + sheet puts the visible part of the page into draw mode: page scroll off, a toolbar at the bottom with 5 ink colours (tokens: the canvas ink plus 4 more under `colors.canvas.pen`), 3 pen sizes, **Undo** (last stroke) and **Done**, and **Cancel**. One finger draws. Leaving the screen, locking the app or Cancel discards the strokes; Done with no strokes adds nothing.
- **Storage:** on Done, all strokes become one `doodle` item. Its box is the strokes' bounding box (plus the pen's half-width); points are stored *relative to the box* (0–1), so a pinch or resize scales the drawing. `body` JSON: `{ "v": 1, "strokes": [{ "pen": "<colour name>", "size": <relative to box width>, "pts": [x0, y0, x1, y1, …] }] }`. Points are thinned (e.g. Ramer–Douglas–Peucker, tolerance about 0.002 page units) and capped (about 4,000 points per doodle; drawing stops adding points past it).
- **Render:** `react-native-svg` paths with rounded caps and joins, smoothed (quadratic midpoints). The pen colour is read from the theme by name, so the ink follows dark mode.
- **TalkBack:** draw mode isn't usable with TalkBack (freehand). The **Doodle** row stays and says so in its hint. Existing doodles announce "Doodle" and have the usual item actions.

### 4.6 GIFs

- **Picking:** **GIF** opens the existing image picker (images only, no editing, `legacy: true` so files outside the photo library can be chosen). If the picked file's `mimeType` isn't `image/gif`, it isn't added; a calm line says "That file isn't a GIF. Use Photo for still pictures." Files over **8 MB [Claude's call]** are refused with "That GIF is too big for the page (8 MB at most)."
- **Media store:** new `importGif(uri)`: the original bytes are encrypted as `full` (no re-encoding, so the animation survives); a first-frame JPEG thumbnail (via the existing prep) is `thumb`. The `media` row's `mime` is `image/gif`; `MediaRecord.mime` widens to `"image/jpeg" | "image/gif"`. Pending until committed, like photos.
- **Item:** kind `gif`, `source` = media id, `addGif` mirrors `addPhoto` (pending check included). Default `w 0.45`, aspect from the GIF, no mat.
- **Render:** `expo-image` with the decrypted `data:image/gif` URI (`cachePolicy="none"`), autoplay. **[Claude's call]** It shows the still thumbnail instead when the system's "Remove animations" setting is on (`AccessibilityInfo.isReduceMotionEnabled`) or when the GIF is off screen.
- **Memory [Builder]:** the media store's `full` cache holds 4 decrypted images; GIFs get their own small cache so a GIF page doesn't evict photos and the reverse. Check on the device that a page with 4 GIFs scrolls smoothly; if not, animate only the selected or most visible GIF.
- Delete removes the media after commit, like `photo_day`.

### 4.7 Handwriting font

- **Font [Claude's call]:** Patrick Hand (SIL Open Font License; one weight; readable at small sizes), bundled into the app at build time with the `expo-font` config plugin from the `@expo-google-fonts/patrick-hand` package. Downloaded once at install by npm, never at run time. Its licence goes in the repo's third-party notices. Needs a native rebuild (`npx expo prebuild --clean`).
- **Where it's used:**
  - Day text notes: the note sheet gets a two-way choice, **Handwritten** / **Plain**; new notes default to Handwritten; stored as `style.hand: true | false`. Old notes (no `hand`) stay Plain.
  - Linked note slips (field items with role `note`) use the handwriting font; titles, tags, ratings and link chips stay in the app font. **[Claude's call]** This is a look change on existing pages; the measured-height loop (7a D6) re-measures them.
- `text-size.ts` gains a character-width factor per font, so first estimates are close before the measured height arrives.

### 4.8 Template variation

- **Seeded, not stored:** an untouched frame is re-arranged on every `load`, so variation is a pure function of a seed: a small PRNG seeded from the entry id. The same entry always gets the same look; two entries of the same type differ. Nothing extra is stored; a touched frame keeps what it has (reconcile already writes only differences, including `style`).
- **What varies [Claude's call]:** photo tilt (−4°…4° instead of the fixed cycle), note-slip tilt (−2°…2°), a strip of washi tape on some photos' top edge (drawn as part of the photo item: `style.tape`), and on about half of the frames a small corner sticker drawn with the title item (`style.corner`). These decorations are part of linked items, so they move and hide with them; they never become separate rows.
- **Tint does not vary [Claude's call]:** a slip keeps its entry type's one `CardTint`, so each type stays recognisable on the page. (The parent spec's "tape colour" variation is covered by the photo tape.)
- **Who chooses the corner stickers [Claude's call]:** each entry type opts in through a new optional field on `EntryTypeDefinition`: `canvas?: { corners?: string[] }` (1–6 emoji), checked in `validate.ts` and documented in CONTRIBUTING. Journal's own types set it (e.g. game 🎮⭐🏆, cooking 🍳🧁🍋, outing 📍🌿☀️, how was the day 🌤️✨, feelings 💭🌱); Habits' win sets 🌱⭐. **Recovery's note and slip set none, and get no tape either**: those pages stay quiet in tone (tilt variation only). Journal never keys anything by another plugin's type id.
- **Units on tags (7a's M3) [Claude's call]:** number fields get an optional `unit` on their field definition (e.g. Hours played: `unit: "h"`), shown after the number on the canvas tag ("62 h") and on Cards. A number field without a unit shows the bare number as today.
- **The switch:** Journal setting `variation` (`"on"` default / `"off"`). Off gives today's fixed tilts and tints and no tape or corner stickers. Turning it on or off notifies, and untouched frames re-arrange on the next `load`; touched frames don't change.
- New day tape and stickers get a small random tilt only when variation is on.

### 4.9 Accessibility

Every new item has a TalkBack label (`itemLabel`): "Sticker, Cherry blossom", "Sticker, First page (gold)", "Washi tape, sage", "Doodle", "GIF". All get 7a's item actions (move, bigger/smaller, rotate, to front/back, delete). Pack stickers in the tray announce their names; colour swatches announce colour names.

## 5. Where it touches code

- `core/plugins/types.ts` + `host.ts`: `stickers` contribution and `PluginDirectory.stickerSources()`.
- `core/entry-types/types.ts` + `validate.ts`: `canvas.corners`, number-field `unit`; CONTRIBUTING; Journal's and Habits' type definitions.
- `core/media/`: `importGif`, `mime` widening, GIF cache.
- `theme/tokens.ts`: `canvas.tape` and `canvas.pen` colour sets (light, dark).
- `plugins/journal/canvas/`: `types.ts` (kinds, style fields), `canvas-service.ts` (`addSticker`, `addTape`, `addDoodle`, `addGif`, pending checks, `variation()` / `setVariation()`), `templates.ts` (seeded variation), `text-size.ts` (per-font factor), new `sticker-pack.ts`, `doodle.ts` (thin, bounds, normalise; pure), `rng.ts` (seeded PRNG; pure).
- `plugins/journal/canvas/screens/`: `canvas-item-view.tsx` (new kinds), `add-sheet.tsx` (rows, switch), new `sticker-tray.tsx`, `tape-picker.tsx`, `draw-layer.tsx`; `note-sheet.tsx` (font choice); `canvas-nodes.tsx` (K3, K4).
- `plugins/gamification/`: `stickers` contribution, banner line.
- `app.json`: `expo-font` plugin with the font.

## 6. Left to the builder

- Task order and size (suggested: must-dos and K3/K4 → stickers contribution and tray → tape → GIF media path and item → doodles → font → variation → device check).
- The die-cut outline technique, the tape's torn-edge path, stroke smoothing, the exact pack list, exact tape and pen colour values (calm, token-based, checked in both themes).
- Whether the GIF cache needs per-page animation limits after the device check.

## 7. Device checks (the plan's last task)

Sticker die-cut look in light/dark; tape translucency over a photo; drawing feels immediate with no page scroll; a doodle pinched ×2 stays sharp; a GIF animates, stops with "Remove animations", and a 4-GIF page scrolls smoothly; the handwriting font renders and its text fits its measured box; variation on vs off on the same entry; an achievement unlocked before 7b appears in the tray; lock during draw mode discards strokes; TalkBack labels for each new kind. Also re-check 7a's K1 on a real phone if one is available.
