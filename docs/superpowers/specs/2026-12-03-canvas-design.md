# Journal canvas and frames: design (Plans 7a and 7b)

*Date: 2026-12-03 · Status: the user chose (2026-12-03) to split the canvas into 7a and 7b, chose tap-to-select editing (option A), and asked Claude to go ahead with its own calls for everything else.*
*Parent spec: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` §6.2–6.8 (Journal views, canvas, frames, templates, stickers, linked vs day items), §9 (achievement stickers). Builds on Plan 2 (Journal data, Cards, media store) and Plan 5 (`gamification.unlocked`).*

Everything below comes from the parent spec unless marked **[Claude's call]**. The user opted out of the design questions, so every choice the spec leaves open is Claude's call.

---

## 1. Intent

The canvas is the scrapbook half of the journal. Cards are the quick, readable record of a day; the canvas is the same day laid out as a paper page you can decorate, where an entry's words and photos land in a frame that already looks good, and where you can add things that belong to the day and not to any entry. The user found a 2D board overwhelming, so the page only scrolls down, and arranging should feel like nudging things on paper, not operating a design tool.

## 2. The split

| Plan | Delivers |
|---|---|
| **7a** | The page (vertical, width = screen), frames, linked items (an entry's fields and photos as live views), day items of two kinds (text notes, photos), tap to select then move / pinch / twist / layer / hide or delete, frames that move (with what's fully inside) and resize, auto-arrange templates for all 8 entry types plus a fallback, the Cards ⇄ Canvas toggle, "View as canvas frame", "Switch whole day to canvas". |
| **7b** | Doodles, GIFs (local files), washi tape, the sticker tray (built-in pack + achievement stickers from `gamification.unlocked`), random template variation and its setting, a handwriting font for canvas text. |

7a is complete on its own: a page with entries, notes and photos that you can arrange. 7b adds the decorating kit to the "+" sheet 7a builds.

## 3. Goals, non-goals, anti-goals

**Goals (7a)**
- One canvas per day. Cards and Canvas are two views of the same data; switching never duplicates or loses anything.
- Every entry has a frame. A never-arranged frame is laid out by its type's template; once the user moves, resizes or rotates one of its linked items, their layout is kept and only new linked items are auto-placed.
- Editing an entry updates its text on the canvas in place; adding a photo adds a linked photo item; removing a photo removes its item; hiding a linked item never changes the entry.
- Writing on the canvas without an entry is allowed (text notes, photos).
- Positions and sizes are relative to page width, so a page looks the same on another phone.

**Non-goals (7a)** everything in 7b; undo history; zoom of the whole page; multi-select; snapping guides; per-day paper styles; frames that rotate.

**Anti-goals: failure even if it works**
- Horizontal scrolling, or a page that drifts sideways while arranging.
- Scrolling that fights with editing: a one-finger drag on paper must always scroll, unless it starts on the selected item.
- A canvas change that silently edits entry data, or an entry edit that resets the user's arrangement.
- Decrypted photos written to disk; red or alarm styling; copy that scolds an empty page.

## 4. Constraints

CLAUDE.md's rules: local only (no network), tokens for every colour, plugins never import each other, migrations `journal:NNN`, sheets in-tree (`<Sheet>`), confirms `<InlineConfirm>`, no `Modal`/`Alert`, React Compiler rules, `npx expo lint` at 0. No new native dependency in 7a: Gesture Handler 3.3 (hook API: `usePanGesture`, `usePinchGesture`, `useRotationGesture`, `useTapGesture`, `useSimultaneousGestures`, `GestureDetector`; already used by the unlock banner), Reanimated 4.7, `react-native-svg` and `expo-image` are installed.

## 5. Approaches considered **[Claude's calls]**

**Editing model (user chose A)**
- *A. Tap to select* (**chosen**): the page scrolls normally; a tap selects an item or frame; one finger on the selected item moves it; two fingers anywhere on the page pinch and twist the selected item; a tap on empty paper deselects.
- *B. Arrange mode*: locks scrolling; more direct, but mode switching is tiresome.

**When frames and linked items come into being**
- *Eagerly, inside `journal.create`*: every entry gets canvas rows at once, but entries made before Plan 7 and photo changes still need a second path.
- *Reconcile on load* (**chosen**): opening a day's canvas (or a frame view) runs one transaction that makes the canvas match the entries: a frame for every entry without one (placed at the bottom of the page, in entry creation order), a linked item for every non-empty field and photo without one, removal of linked photo items whose photo left the entry, and a re-run of auto-arrange for untouched frames. One code path covers new entries, old entries, edits from the form and entries created by Habits or Recovery.

**Coordinates**
- *Pixels*: break on another phone.
- *Page-width units* (**chosen**): page width = 1. `x`, `y`, `w`, `h` and text size are fractions of the page width; `y` grows down without limit. Rotation in degrees about the item's centre.

**Where gesture state lives**
- *React state per frame of a drag*: re-renders the page on every touch move.
- *Reanimated shared values on the UI thread* (**chosen**), written to the database once when the gesture ends.

**Text height**
- *Estimate only*: a long note can spill past its frame.
- *Estimate, then measure* (**chosen**): templates estimate text height from length and width; a text item renders at its width with automatic height and reports its measured height back; the service stores it (this is not a user touch) and, if the frame is untouched, re-arranges. Width is fixed, so this settles in one pass.

## 6. The model

### 6.1 Tables (`journal:003`)

`journal_frames`: `entry_id` (PK, references `journal_entries` ON DELETE CASCADE), `day`, `x`, `y`, `w`, `h`, `sized` (0/1: the user resized it), `created_at`.

`journal_canvas_items`: `id` (PK), `day`, `entry_id` (NULL for day items), `kind` (`field` | `photo` | `links` | `text` | `photo_day`; 7b adds `sticker`, `tape`, `doodle`, `gif`), `source` (field key, media id, or NULL), `body` (a day text note's text; NULL otherwise), `style` (JSON for template look: role, tint, mat; 7b uses it for variation), `x`, `y`, `w`, `h`, `rotation`, `font` (text size in page units, NULL for non-text), `z`, `hidden` (0/1), `touched` (0/1: moved, resized or rotated by the user), `created_at`, `updated_at`. Index on `(day, z)`.

A linked item is identified by `(entry_id, kind, source)`; at most one each.

### 6.2 Linked items

- **field**: one per non-empty `text`, `longText`, `number` or `rating` field. The text shown is read from the entry at render time (live view). A field emptied later keeps its row (and position) and renders nothing; refilled, it shows again in place.
- **photo**: one per entry photo (`source` = media id). Removing the photo from the entry deletes the row.
- **links**: the entry's link chips (habit or behaviour), if it has any.
- **Hide** sets `hidden = 1`. Selecting the frame offers "Show hidden (n)", which clears it for that frame's entry.
- Deleting an entry deletes its frame and linked items in the same transaction. Day items stay.

### 6.3 Day items (7a)

- **text** note: typed in a sheet; stored in `body`; tinted paper slip.
- **photo_day**: picked from the library through the existing media store (encrypted, `commit` inside the item's insert transaction); its media is removed when the item is deleted.
- Added via the "+" button: placed at the centre of the visible part of the page, on top (`z` = max + 1).
- Delete asks once with `<InlineConfirm>` in the selection bar.

### 6.4 Frames

- A frame is a dashed rounded rectangle drawn beneath all items, with its type's name as a small label on its top edge. Frames have no `z` among items and never rotate.
- New frame: full page width minus margins, placed below the lowest frame or item, in entry creation order.
- **Moving a frame** moves every item whose rotated bounding box lies fully inside the frame (day items and any entry's linked items alike). Items outside or crossing the edge stay put.
- **Resizing** (a corner handle while selected) never moves items. It sets `sized`; from then on auto-arrange keeps the frame's size and lays out inside it (overflow is cropped in frame view, as intended).
- **Untouched** = none of the frame's linked items has `touched = 1`. While untouched, every reconcile re-arranges all of the frame's linked items (and sets the frame's height unless `sized`). Once touched, only new linked items are placed: at the first free spot inside the frame, else below its lowest item, growing the frame if not `sized`.

### 6.5 The page

- Width = screen width. Height = lowest bottom of any frame or item + half a screen of room, at least one screen.
- Paper colour, dot grid and frame line come from new canvas tokens (`colors.canvas.{paper, dot, frameLine, mat, ink}`), defined for light and dark.
- Photos render from the `thumb` size unless the item is wider than the thumb on screen, then `full` (the full cache is small; a day rarely needs it).

## 7. Templates (auto-arrange) **[Claude's calls]**

A template is a pure function `arrange(entry, type, frame) → { height, rects }` in `src/plugins/journal/canvas/templates.ts`, keyed by `templateId`. Roles drawn from the type: **title** (the `titleField`, large), **rating** (stars), **numbers** (small tag, e.g. "12 h"), **notes** (`longText`, a paper slip), **photos** (white-mat polaroids), **links** (chips). Layouts, all with fixed small tilts in 7a:

| templateId | Layout |
|---|---|
| `game` | Title across the top; first photo as a large polaroid left, rating and hours tag stacked right; note below; more photos in a row under it. |
| `cooked` | Title top; photo centred large; rating under it; notes slip below. |
| `outing` | Photos scattered as overlapping polaroids across the top; place title on a tag; notes below. |
| `day`, `feelings` | Note slip first and wide; photos small along the bottom. |
| `win` | Links chip and title top; note; photos. |
| `note`, `slip` | Text slips stacked (no photos in these types). |
| fallback | Title (or type name), then each field in order, then photos in a grid. |

7b adds seeded random variation (tilt, tint) and a setting to turn it off.

## 8. Interaction

```
┌──────────────────────────────┐
│ ‹ Today ›     [Cards|Canvas] │  segmented toggle (choice remembered)
│┌ ─ Game cleared ─ ─ ─ ─ ─ ─┐ │
││ ELDEN RING                 │ │  frame: dashed, label on the edge
││ ┌──────┐  ★★★★☆           │ │
││ │photo │  [62 h]          │ │
││ └──────┘ ╭───────────╮     │ │
││          │ the dragon │    │ │  linked note (live view)
│└ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘ │
│      ╭ day note ╮            │  day item between frames
│                         (+)  │  add: Entry · Text note · Photo
└──────────────────────────────┘
selected item → bar: To front · To back · Hide/Delete · Edit · Done
```

- **Tap** an item: select it (outline + selection bar). Tap the frame's label or empty space inside a frame: select the frame. Tap empty paper: deselect.
- **One finger** on the selected item: move it. Anywhere else: the page scrolls.
- **Two fingers** anywhere on the page while something is selected: pinch resizes (text scales its font with it), twist rotates. Frames: pinch is ignored (they resize by the handle), twist is ignored.
- Selection bar: **To front**, **To back**, **Hide** (linked) or **Delete** (day item, with confirm), **Edit** (a text note opens its sheet; a linked item opens the entry editor), **Done**. A selected frame: **Edit entry**, **Show hidden (n)**, **Done**.
- Moving near the top or bottom edge does not auto-scroll in 7a; drop it, scroll, pick it up again.
- **TalkBack**: every item is focusable with a label ("Photo, Game cleared", "Note: …") and accessibility actions: move up, move down, move left, move right, bigger, smaller, rotate, to front, to back, hide or delete. Cards stays the fully accessible reading view.
- Selection clears when the app locks or the day changes (`useChanged`). Sheets close on lock as they already do.

**Views and navigation**
- The Journal day screen gets a Cards | Canvas segmented toggle in its header; the choice is saved in Journal's settings (`view`). "Add entry" stays on both.
- Entry detail gets **View as canvas frame** (route `/journal/frame?id=`: the frame's rectangle of the day's canvas, scaled to the screen width, everything outside cropped, read-only, with **Open the day's canvas**) and **Switch whole day to canvas** (saves `view = canvas`, returns to the Journal tab on that day).
- The day screen accepts a `day` route param so other screens can open a given day.

## 9. Testing

- Pure modules with unit tests: units and geometry (`inside`, rotated bounds, free spot, page height), every template (no overlaps beyond intended, all rects inside the frame width, deterministic), reconcile planning (a diff from entries + current rows to inserts/updates/deletes).
- The canvas service against `test-db.ts`: reconcile for new/old/edited/deleted entries, untouched vs touched frames, frame move carrying only fully-inside items, hide/show, day item add/delete with media commit and removal, measured heights.
- Screens with jest-expo: toggle persists, selection bar actions, accessibility actions change the stored transform, frame view crops (transform maths), detail buttons route correctly.
- Device checks on the emulator: scroll vs drag, pinch/twist on small items, frame move, a page from one emulator size looks the same on another, lock while a sheet is open.

## 10. Left to the builder

Exact template rect numbers and tilts, gesture thresholds, the selection bar's look, the paper dot spacing, the label copy beyond what's above (calm, no exclamation marks), and the module layout under `src/plugins/journal/canvas/`.
