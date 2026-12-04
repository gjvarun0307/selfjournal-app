# Plan 7a: Journal canvas and frames Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each journal day gets a vertical paper canvas next to Cards. Every entry has a frame that its type's template lays out. The user taps to select a frame or item, then moves, pinches, twists, layers or hides it. Text notes and photos can be added straight onto the page. An entry can also be viewed as its cropped frame.

**Architecture:**
- **Data:** two Journal tables (`journal:003`): `journal_frames` (one per entry) and `journal_canvas_items` (linked items that show an entry's fields and photos, and day items: text notes and photos). All positions are in page-width units (page width = 1).
- **Reconcile:** `CanvasService.load(day)` reconciles in one transaction, using a pure planner (`reconcile.ts`) and pure templates (`templates.ts`). It creates missing frames and linked items, drops linked photo items whose photo left the entry, and re-arranges untouched frames. Mutations are small transactions that notify subscribers.
- **UI:** one `CanvasPage` renderer serves both the editable day canvas and the read-only cropped frame view. Gestures use Gesture Handler 3 hooks, and live transforms live in Reanimated shared values that are written to the DB once when the gesture ends.

**Tech Stack:** Existing only (Expo SDK 58, Expo Router, TypeScript, Jest/jest-expo, better-sqlite3 in tests). Gesture Handler 3.3 hook API (`usePanGesture`, `usePinchGesture`, `useRotationGesture`, `useTapGesture`, `useSimultaneousGestures`, `GestureDetector`; tests use `react-native-gesture-handler/jest-utils` `fireGestureHandler`/`getByGestureTestId`, as in `src/plugins/gamification/screens/unlock-banner.test.tsx`), Reanimated 4.7, `expo-image`. **No new dependencies, no native rebuild.**

**Spec:** `docs/superpowers/specs/2026-12-03-canvas-design.md` (every § below refers to it). Parent: `docs/superpowers/specs/2026-11-11-selfjournal-app-design.md` §6.2–6.8.

## Decisions in this plan (check these)

| # | Decision | Alternative |
|---|---|---|
| D1 | Canvas rows are created lazily by `load(day)` (reconcile), not inside `journal.create`. `journal.remove` deletes the entry's frame and linked items in its own transaction. | Eager creation in `create` + a backfill path. |
| D2 | Page units: page width = 1. Item rect `{x, y, w, h}` is the unrotated box (top-left), `rotation` in degrees about its centre, `font` in page units. A new frame is `x 0.04, w 0.92`, placed `0.06` below the lowest frame or item bottom (or at `y 0.04` on an empty page). | Pixels. |
| D3 | Clamps (`clampItem`): `w` in `[0.08, 1.2]`, `h` scales with `w` (aspect kept), centre x in `[0, 1]`, `y ≥ 0`, rotation normalised to `(-180, 180]`. Frames: `w` in `[0.3, 1]`, `h ≥ 0.15`, `x` in `[0, 1 − w]`, `y ≥ 0`. | Unclamped (a lost item off the side). |
| D4 | Fonts (page units): title `0.07`, note `0.042`, tag `0.038`, rating `0.05`, links `0.036`, day text note `0.045`. Estimate: chars per line `floor(w / (font × 0.52))` (min 1), line height `font × 1.35`, slip padding `0.02` each side. | Measure only. |
| D5 | Untouched frame ⇒ every `load` re-arranges all its linked items and (unless `sized`) its height; the update is written only if a value differs by > `0.001`. Touched ⇒ only new linked items are placed by `freeSpot`. | Arrange once. |
| D6 | Measured heights: a text item reports its rendered height (`reportHeight(id, h)`) when it differs from the stored `h` by > `0.002`. This never sets `touched`. Templates use a stored `h` as the measured height when the row's `w` matches the arranged `w` within `0.001`. | Estimate only. |
| D7 | Layering: `toFront` / `toBack` only (`z = max + 1` / `min − 1`). Frames have no `z` and draw beneath all items. | Step forward/back. |
| D8 | View choice: Journal setting key `view` (`"cards"` default, or `"canvas"`), read and written through `CanvasService.view()/setView()`, which notifies subscribers. | Per-day choice. |
| D9 | Photos on the canvas load `thumb` when the item's on-screen width × pixel ratio ≤ `640`, else `full`. | Always full (the full cache holds 4). |
| D10 | Accessibility actions on a selected or focused item: move up/down/left/right by `0.02`, bigger/smaller ×`1.1` / ÷`1.1`, rotate `+15°`, to front, to back, hide (linked) or delete (day item). | None (Cards only). |

## Global Constraints

- Android first; no web; no `.web.tsx`. Local-only. **No network calls.** No new packages.
- Colours, spacing, radii and fonts only from `src/theme/tokens.ts`. No colour literals in components. **No red**, no alarm styling. Canvas colours are new tokens `colors.canvas.{paper, dot, frameLine, mat, ink}` for light and dark.
- Page units only in stored data (D2). Never store pixels.
- The page scrolls vertically only: no horizontal scroll, ever (`horizontal` never set; content width = screen width; clamps D3).
- Linked items are live views: the shown text and photos are read from the entry at render time; canvas code never writes `journal_entries`, `journal_entry_photos` or `journal_entry_links`.
- Day items never appear in Cards or entry detail. Deleting an entry removes its frame and linked items only.
- Decrypted media only via `<MediaImage>` / `useMediaUri` (in-memory `data:` URIs). Day photo media: `importImage` → `commit(tx, [id])` inside the item insert transaction; `media.remove([id])` after the delete commits.
- Inside `db.transaction(async tx => …)` use only `tx`; notify only after commit. `load` never notifies (it would loop with subscribers that reload).
- Sheets are `<Sheet>` (`@/core/ui/sheet`, never nest a vertical ScrollView); confirms are `<InlineConfirm>`; no RN `Modal`/`Alert`. Close sheets and clear selection when `locked` turns true, and clear selection when the day changes (`useChanged`, never `setState` in an effect).
- React Compiler: read service state through hook return values; keep latest callbacks with `useEffectEvent`; `npx expo lint` stays at 0 problems.
- Copy: calm, no exclamation marks, no scolding. Empty canvas copy: "A blank page. Add an entry, a note or a photo."
- Migration id `journal:003`. Never edit `journal:001`/`002`.
- After adding a route file, start Metro once on port **8082** (without `CI=1`) to regenerate `.expo/types/router.d.ts`, then run `tsc`.
- Load the relevant installed skills before UI work (`expo:expo-router`, `expo:expo-animation`, `expo:expo-native-ui`, `expo:expo-design-system`) and `superpowers:test-driven-development`. Check Gesture Handler / Reanimated APIs against the installed `node_modules` types and the SDK 58 docs, never from memory.
- Commits: plain conventional commits, **no trailers**. File names kebab-case; tests colocated. Jest runs in `Europe/London`. Each task ends with `npm test`, `npx tsc --noEmit` and `npx expo lint` clean.

## Review Focus

1. **An entry edited after the user arranged its frame.** Changing a field updates the text in place, a new photo lands at a free spot inside the frame, and nothing the user moved jumps. Test: Task 3 ("touched frame keeps positions on edit").
2. **Days that existed before Plan 7, and entries made by Habits or Recovery.** Opening such a day stacks one frame per entry in creation order, with no frames overlapping, and a second `load` changes nothing. Test: Task 3 ("old day stacks frames, idempotent").
3. **Deleting an entry while a day note sits on its frame.** The frame and its linked items go, and the day note stays where it was. Test: Task 3 ("entry delete keeps day items").
4. **A rotated item near a frame edge when the frame moves.** It is carried only if its rotated bounds are fully inside the frame. Test: Task 1 (`fullyInside` with rotation) and Task 4 ("moveFrame carries only fully-inside items").
5. **The app locks mid-edit.** The text sheet closes, the selection clears, and nothing half-typed is saved. Test: Task 7 ("lock closes the note sheet and clears selection").

---

## File Structure

```
src/theme/tokens.ts                          # + colors.canvas
src/plugins/journal/
  index.ts                                   # + journal:003
  journal-service.ts (+test)                 # remove() also deletes frame + linked items
  canvas/
    types.ts                                 # CanvasItem, CanvasFrame, ItemKind, Transform, CanvasDay, JournalView
    geometry.ts (+test)                      # bounds, fullyInside, clamps, freeSpot, pageHeight, newFramePosition, applyPinch
    text-size.ts (+test)                     # FONT, estimateTextHeight
    templates.ts (+test)                     # arrange(templateId, …)
    reconcile.ts (+test)                     # planReconcile (pure)
    canvas-service.ts (+test)                # createCanvasService / getCanvasService
    use-canvas.ts                            # useCanvas(), useCanvasDay(day)
    screens/
      canvas-page.tsx (+test)                # paper, frames, items; editable or read-only; crop window
      canvas-item-view.tsx                   # renders one item by kind, reports text height
      canvas-editor.tsx (+test)              # selection, gestures, selection bar, a11y actions, + sheet
      note-sheet.tsx                         # add/edit a day text note
      frame-screen.tsx (+test)               # /journal/frame?id=
  screens/
    day-screen.tsx (+test)                   # Cards | Canvas toggle, day param
    entry-detail-screen.tsx (+test)          # View as canvas frame, Switch whole day to canvas
src/app/(tabs)/index.tsx                     # passes ?day=
src/app/journal/frame.tsx                    # route
```

---

### Task 1: Canvas types, tokens and geometry

**Files:**
- Create: `src/plugins/journal/canvas/types.ts`, `src/plugins/journal/canvas/geometry.ts`, `src/plugins/journal/canvas/geometry.test.ts`
- Modify: `src/theme/tokens.ts` (add `canvas` to `ColorTokens`, `light`, `dark`)

**Interfaces:**
- Produces (`types.ts`):
  - `type ItemKind = "field" | "photo" | "links" | "text" | "photo_day"`
  - `interface Rect { x: number; y: number; w: number; h: number }`
  - `interface Transform extends Rect { rotation: number; font: number | null }`
  - `interface ItemStyle { role?: "title" | "note" | "tag" | "rating" | "links" | "photo"; tint?: CardTint; mat?: boolean }`
  - `interface CanvasItem extends Transform { id: string; day: DayKey; entryId: string | null; kind: ItemKind; source: string | null; body: string | null; style: ItemStyle; z: number; hidden: boolean; touched: boolean }`
  - `interface CanvasFrame extends Rect { entryId: string; day: DayKey; sized: boolean; createdAt: number }`
  - `type JournalView = "cards" | "canvas"`
  - `interface CanvasDay { day: DayKey; frames: CanvasFrame[]; items: CanvasItem[] /* z ascending, hidden included */; entries: Record<string, JournalEntry>; height: number }`
- Produces (`geometry.ts`): `PAGE_MARGIN = 0.04`, `FRAME_GAP = 0.06`, `rotatedBounds(t: Transform): Rect`, `fullyInside(t: Transform, r: Rect): boolean`, `clampItem(t: Transform): Transform`, `clampFrame(r: Rect): Rect`, `applyPinch(t: Transform, scale: number): Transform` (scales `w`, `h`, `font` about the centre, then clamps), `newFramePosition(frames: Rect[], items: Transform[]): { x: number; y: number }`, `freeSpot(frame: Rect, occupied: Rect[], size: { w: number; h: number }): { x: number; y: number }`, `contentBottom(frames: Rect[], items: Transform[]): number`, `pageHeight(contentBottom: number, viewportUnits: number): number` (= `max(contentBottom + viewportUnits / 2, viewportUnits)`).

- [ ] **Step 1: Write failing tests** in `geometry.test.ts`:
  - `rotatedBounds` of `{x 0, y 0, w 0.2, h 0.1, rotation 90}` ≈ `{x 0.05, y −0.05, w 0.1, h 0.2}`; rotation 0 returns the rect unchanged.
  - `fullyInside`: an unrotated 0.2×0.1 item at `(0.1, 0.1)` is inside frame `{0, 0, 0.5, 0.5}`; the same item rotated 45° at `(0.32, 0.1)` is **not** (its bounds cross `x 0.5`), and unrotated at `(0.32, 0.1)` it is.
  - `clampItem`: `w 2` → `1.2` with `h` scaled by the same factor; centre x kept in `[0, 1]` (an item at `x 1.5, w 0.2` ends with centre `1`); `y −0.3` → `0`; rotation `270` → `−90`, `−180` → `180`.
  - `clampFrame`: `w 0.1` → `0.3`; `x 0.9, w 0.5` → `x 0.5`; `h 0.05` → `0.15`.
  - `applyPinch(t, 2)` doubles `w`, `h` and `font` and keeps the centre; `applyPinch(t, 0.01)` stops at `w 0.08`.
  - `newFramePosition([], [])` = `{x 0.04, y 0.04}`; with a frame bottom at `0.8` and an item bottom at `1.1` it is `{x 0.04, y 1.16}`.
  - `freeSpot`: in an empty frame it returns the frame's top-left plus `PAGE_MARGIN`; with that spot occupied it returns a spot that doesn't overlap; when nothing fits it returns a spot below the lowest occupied rect (inside the frame's x range).
  - `pageHeight(0.3, 2)` = `2`; `pageHeight(3, 2)` = `4`.
- [ ] **Step 2: Run** `npx jest src/plugins/journal/canvas/geometry.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `types.ts` and `geometry.ts` with the signatures above and the values in D2/D3. `freeSpot` scans candidate positions row by row in steps of `0.02` inside the frame (margin `PAGE_MARGIN`) and returns the first one whose rect overlaps no occupied rect. If none fits, it returns `{x: frame.x + PAGE_MARGIN, y: maxBottom + 0.02}`.
- [ ] **Step 4: Add tokens.** `ColorTokens.canvas: { paper: string; dot: string; frameLine: string; mat: string; ink: string }` with light `{ paper "#F4ECD8", dot "#E3D8BF", frameLine "#B9A98A", mat "#FFFFFF", ink "#3A2F22" }` and dark `{ paper "#2A251D", dot "#3A3328", frameLine "#6E6250", mat "#EDE6D8", ink "#F1EAD9" }`.
- [ ] **Step 5: Run** `npm test`, `npx tsc --noEmit` and `npx expo lint`. Expected: all pass, 0 problems.
- [ ] **Step 6: Commit** `feat(journal): canvas types, geometry and tokens`.

### Task 2: Text sizing and templates

**Files:**
- Create: `src/plugins/journal/canvas/text-size.ts` (+`.test.ts`), `src/plugins/journal/canvas/templates.ts` (+`.test.ts`)

**Interfaces:**
- Consumes: Task 1 types and `PAGE_MARGIN`; `EntryTypeDefinition`, `JournalEntry`.
- Produces:
  - `FONT = { title: 0.07, note: 0.042, tag: 0.038, rating: 0.05, links: 0.036, dayNote: 0.045 } as const`; `estimateTextHeight(text: string, w: number, font: number, slip: boolean): number`.
  - `itemKey(kind: ItemKind, source: string | null): string` (`"field:remember"`, `"photo:<mediaId>"`, `"links:"`).
  - `interface Placed { kind: "field" | "photo" | "links"; source: string /* field key, media id, or "" for links */; x: number; y: number /* relative to the frame's top-left */; w: number; h: number; rotation: number; font: number | null; style: ItemStyle }`
  - `interface ArrangeInput { entry: JournalEntry; type: EntryTypeDefinition | undefined; frameW: number; measured: Record<string /* itemKey */, { w: number; h: number }>; photoAspect: Record<string /* mediaId */, number /* w/h */> }`
  - `arrange(templateId: string, input: ArrangeInput): { height: number; items: Placed[] }`. `linkedSources(entry, type): { kind; source }[]` lists what should exist: every non-empty field of kind text/longText/number/rating (rating > 0), every photo, and `links` if `entry.links.length > 0`. Fields not in the type (legacy keys) are skipped.

- [ ] **Step 1: Write failing tests.**
  - `text-size.test.ts`: an empty string gives one line; 100 chars at `w 0.5`, `font 0.042` gives `ceil(100 / floor(0.5 / 0.02184)) = 5` lines → `5 × 0.042 × 1.35` (+ `0.04` when `slip`); `"a\nb"` counts two lines.
  - `templates.test.ts`, for each of `game`, `cooked`, `outing`, `day`, `feelings`, `win`, `note`, `slip` and an unknown id (the fallback), on a fixture entry with every field filled and 3 photos (0 photos for `note`/`slip`):
    - `items` holds exactly one `Placed` per `linkedSources` entry;
    - every item's rotated bounds lie within `x ∈ [0, frameW]` and `y ∈ [0, height]`;
    - no two items' unrotated rects overlap by more than 15% of the smaller one's area, except in `outing`, which overlaps its polaroids on purpose (it is exempt for photo–photo pairs only);
    - calling `arrange` twice returns deep-equal results (deterministic);
    - a `measured` height for the note's key, at the same `w`, is used instead of the estimate, and `height` grows by the difference.
  - An entry with only a title field filled (`game` with `game: "Celeste"`) arranges just the title, and `height` is less than with every field filled.
  - Photo `h` = `w / photoAspect[id]` (default aspect `4/3` when it's missing).
- [ ] **Step 2: Run** `npx jest src/plugins/journal/canvas/text-size.test.ts src/plugins/journal/canvas/templates.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `text-size.ts` (D4) and `templates.ts` following spec §7's table. Use small fixed tilts in `[−4°, 4°]` (photos and slips only, titles at 0). Photos get `style { role: "photo", mat: true }`, notes get `{ role: "note", tint: type.card.tint }`, the title gets `{ role: "title" }`, numbers get `{ role: "tag" }`, rating gets `{ role: "rating" }` and links get `{ role: "links" }`. Inner padding is `PAGE_MARGIN`. `height` = the lowest rotated bottom + `PAGE_MARGIN`, with a minimum of `0.25`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Run** `npm test`, `npx tsc --noEmit` and `npx expo lint`, then **commit** `feat(journal): canvas templates for every entry type`.

### Task 3: Migration, reconcile and `load`

**Files:**
- Modify: `src/plugins/journal/index.ts` (add `journal:003`), `src/plugins/journal/journal-service.ts` (`remove`), `src/plugins/journal/journal-service.test.ts`
- Create: `src/plugins/journal/canvas/reconcile.ts` (+test), `src/plugins/journal/canvas/canvas-service.ts` (+test), `src/plugins/journal/canvas/use-canvas.ts`

**Interfaces:**
- Consumes: Tasks 1–2; `JournalService.listDay`; `ctx.media.info` for photo aspect.
- Produces:
  - `journal:003`:
    ```sql
    CREATE TABLE journal_frames (entry_id TEXT PRIMARY KEY REFERENCES journal_entries(id) ON DELETE CASCADE,
      day TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
      sized INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
    CREATE INDEX journal_frames_day ON journal_frames (day);
    CREATE TABLE journal_canvas_items (id TEXT PRIMARY KEY, day TEXT NOT NULL, entry_id TEXT, kind TEXT NOT NULL,
      source TEXT, body TEXT, style TEXT NOT NULL DEFAULT '{}', x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL,
      h REAL NOT NULL, rotation REAL NOT NULL DEFAULT 0, font REAL, z INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0,
      touched INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX journal_canvas_items_day ON journal_canvas_items (day, z);
    CREATE UNIQUE INDEX journal_canvas_items_linked ON journal_canvas_items (entry_id, kind, source) WHERE entry_id IS NOT NULL;
    ```
    (`source` for `links` is the empty string `''`, so the unique index works.)
  - `planReconcile(input: { entries: JournalEntry[]; typeOf(id: string): EntryTypeDefinition | undefined; frames: CanvasFrame[]; items: CanvasItem[]; photoAspect: Record<string, number> }): ReconcilePlan` where `ReconcilePlan = { insertFrames: CanvasFrame[]; updateFrames: CanvasFrame[]; insertItems: Omit<CanvasItem, "id" | "z">[]; updateItems: { id: string; t: Transform; style: ItemStyle }[]; deleteItemIds: string[]; deleteFrameIds: string[] }`. Pure.
  - `interface CanvasService { load(day: DayKey, viewportUnits?: number /* window height / width, default 2 */): Promise<CanvasDay>; view(): Promise<JournalView>; setView(v: JournalView): Promise<void>; subscribe(listener: () => void): () => void }` (Task 4 adds the mutations). `createCanvasService(ctx, lookupType, opts?: { now?(): number; randomId?(): string })`, `getCanvasService(ctx, lookupType)` (one per context, like `getJournalService`).
  - `useCanvas(): CanvasService`; `useCanvasDay(day: DayKey): CanvasDay | null`. It loads on mount, reloads when either the canvas or the journal service notifies, and ignores stale results.

- [ ] **Step 1: Write failing tests** (`reconcile.test.ts`, pure):
  - "old day stacks frames, idempotent": 3 entries and no rows → 3 `insertFrames` in `createdAt` order, each placed at `newFramePosition` of the ones before it (no overlap), with linked items from `arrange` offset by each frame's `x`/`y`. Applying the plan and planning again returns an empty plan.
  - "untouched frame re-arranges": an entry whose note got longer → `updateItems` for the moved items and an `updateFrames` with the new height. A `sized` frame keeps its height.
  - "touched frame keeps positions on edit": one linked item `touched`. A changed field produces no update for any item, and a new photo is inserted at `freeSpot` inside the frame. If the frame isn't `sized` and the spot is below its bottom, the frame grows to fit.
  - "photo removed": a linked photo item whose media id left `entry.photoIds` is in `deleteItemIds`.
  - "emptied field keeps its row": the field's item is neither deleted nor inserted again.
  - Frames or items whose entry is no longer in `entries` → `deleteFrameIds` / `deleteItemIds` (belt and braces; `remove` already deletes them).
  - Day items (`entryId null`) are never touched by the plan.
- [ ] **Step 2: Write failing service tests** (`canvas-service.test.ts`, using the `setup()` harness of `journal-service.test.ts` with `createTestServices` + `PluginHost(ALL_PLUGINS)`):
  - `load` on a day with two entries returns 2 frames and their items, `z` ascending, `entries` keyed by id, and `height` = `pageHeight(contentBottom, 2)` (default `viewportUnits` 2). Calling `load` twice writes nothing the second time (count `updated_at` changes).
  - `load` never calls subscribers.
  - "entry delete keeps day items" (in `journal-service.test.ts`): insert a day `text` item row on the entry's frame and remove the entry. The frame and linked items are gone, and the day item is still there with the same `x`/`y`.
  - `view()` defaults to `"cards"`. `setView("canvas")` persists across a new service on the same DB and notifies subscribers.
- [ ] **Step 3: Run** `npx jest src/plugins/journal`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement** the migration. Change `journal.remove` to also `DELETE FROM journal_canvas_items WHERE entry_id = ?` and `DELETE FROM journal_frames WHERE entry_id = ?` inside its transaction. Then implement `planReconcile` and `CanvasService.load`. `load` reads the entries (`listDay`), frames and items, and the aspect of each linked photo (`ctx.media.info`, read before the transaction). It plans, then applies the plan in one `ctx.db.transaction`. It gives new items `z = max + 1` in plan order and re-reads them. `view`/`setView` use `ctx.settings` key `view`.
- [ ] **Step 5: Run** `npx jest src/plugins/journal`, `npm test`, `npx tsc --noEmit` and `npx expo lint`. Expected: all pass.
- [ ] **Step 6: Commit** `feat(journal): canvas tables, reconcile and load`.

### Task 4: Canvas mutations

**Files:**
- Modify: `src/plugins/journal/canvas/canvas-service.ts` (+test)

**Interfaces:**
- Consumes: Tasks 1–3; `ctx.media.commit/remove/info`.
- Produces (added to `CanvasService`; each runs in one transaction and notifies after commit):
  - `setTransform(id: string, t: Transform): Promise<void>`: stores `clampItem(t)` and sets `touched = 1`.
  - `moveFrame(entryId: string, dx: number, dy: number): Promise<void>`: moves the frame (`clampFrame`, with the applied delta re-derived after clamping) and every item on that day with `fullyInside(item, frameBefore)`, by the same applied delta. Carried items are **not** marked `touched`. `carriedBy(frame: Rect, items: CanvasItem[]): string[]` is exported, pure, for the UI preview.
  - `resizeFrame(entryId: string, w: number, h: number): Promise<void>`: `clampFrame`, sets `sized = 1`, moves no items.
  - `toFront(id)`, `toBack(id)` (D7). `hide(id)` (linked items only; throws for day items). `showHidden(entryId)`.
  - `addText(day: DayKey, body: string, at: { x: number; y: number }): Promise<CanvasItem>`: `w 0.5`, `font FONT.dayNote`, `h = estimateTextHeight(body, 0.5, FONT.dayNote, true)`, centred on `at`, `style { role: "note", tint: "sand" }`, top `z`. `editText(id, body)`. Both trim the text, and a blank body throws.
  - `addPhoto(day: DayKey, mediaId: string, at: { x; y }): Promise<CanvasItem>`: kind `photo_day`, `source = mediaId`, `w 0.45`, `h` from `media.info` aspect, `style { role: "photo", mat: true }`, top `z`, and `ctx.media.commit(tx, [mediaId])` in the same transaction.
  - `removeDayItem(id): Promise<void>`: day items only. It deletes the row, then after commit calls `media.remove([source])` for `photo_day` (a failure there is logged, not thrown).
  - `reportHeight(id: string, h: number): Promise<void>`: D6. It doesn't set `touched` and doesn't notify unless the stored `h` changed.

- [ ] **Step 1: Write failing tests:**
  - "moveFrame carries only fully-inside items": a frame `{0.04, 0.1, 0.92, 0.6}` holds three day items: one fully inside, one crossing the right edge, and one rotated 45° whose unrotated box is inside but whose rotated bounds cross the bottom. After `moveFrame(id, 0, 0.5)` only the first item moved, by `0.5`, and it is not `touched`.
  - `setTransform` clamps (an `x` that pushes the centre past `1` ends at centre `1`) and sets `touched`. A later `load` after editing that entry's text does not move any of its items.
  - `resizeFrame` sets `sized`, and a later `load` with a longer note keeps the frame height.
  - `toFront`/`toBack` order: the `z` order in `load().items` changes as expected.
  - `hide` and then `showHidden`. `hide` on a day item rejects.
  - `addText` with `"  "` rejects. `addText` then `editText` stores the trimmed text.
  - `addPhoto` commits the media (no `pending` rows). `removeDayItem` deletes the row and calls `media.remove`. Neither works on a linked item.
  - `reportHeight` on an untouched frame's note: the next `load` re-arranges using that height (the frame's height grows). On a `touched` frame it only stores `h`.
  - Every mutation notifies subscribers exactly once.
- [ ] **Step 2: Run** `npx jest src/plugins/journal/canvas/canvas-service.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the mutations with the signatures and rules above.
- [ ] **Step 4: Run** `npx jest src/plugins/journal`, `npm test`, `npx tsc --noEmit` and `npx expo lint`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(journal): canvas mutations`.

### Task 5: Rendering the page (read-only)

**Files:**
- Create: `src/plugins/journal/canvas/screens/canvas-page.tsx` (+test), `src/plugins/journal/canvas/screens/canvas-item-view.tsx`

**Interfaces:**
- Consumes: `CanvasDay` (Task 3), `FONT` (Task 2), tokens (Task 1), `MediaImage`, `LinkChips` (`../../screens/link-chip`), `Rating` (`../../screens/rating`), `host.entryType`.
- Produces:
  - `<CanvasPage day={CanvasDay} widthPx={number} crop?: Rect onTextHeight?={(id: string, h: number) => void} renderItem?={(item, node) => ReactNode} renderFrame?={(frame, node) => ReactNode} />`. It draws the paper (`colors.canvas.paper` with a dot grid: SVG pattern in `colors.canvas.dot`). Its height is `day.height × widthPx`, or, with `crop`, the crop rect scaled so `crop.w` fills `widthPx` with everything outside clipped (`overflow: "hidden"`, content translated by `−crop.x`, `−crop.y`). Frames draw as dashed `colors.canvas.frameLine` rounded rects with the type name label on the top edge. Items are drawn in `z` order with hidden ones skipped. `renderItem` and `renderFrame` let Task 6 wrap each node with gestures.
  - `<CanvasItemView item entry? widthPx onTextHeight? />` renders by kind:
    - `field`: the entry's current value, styled by role (title / note slip on `colors.tints[tint]` / tag / `Rating` stars). It renders nothing when the field is empty.
    - `photo` / `photo_day`: `MediaImage` with a `colors.canvas.mat` border, thumb or full per D9.
    - `links`: `LinkChips`.
    - `text`: a day note slip.
    It positions at `x × widthPx`, `y × widthPx`, `w × widthPx`, with `transform: [{ rotate }]`. Text kinds use automatic height and call `onTextHeight(id, layoutHeight / widthPx)`.
  - `testID`s: `canvas-item-<id>`, `canvas-frame-<entryId>`.

- [ ] **Step 1: Write failing tests** (`canvas-page.test.tsx`, with the `AppProvider` + test services harness of `day-screen.test.tsx`, using a `CanvasDay` built by `load`):
  - A game entry renders its title text, its note text and one `media-image` per photo. A hidden item is not rendered.
  - Positions are relative: at `widthPx 400` an item at `x 0.25` has `left 100`, and at `widthPx 800` it has `left 200`.
  - An emptied field renders nothing.
  - `crop` = the frame rect, at `widthPx 400`: the content is translated by `−frame.x × scale`, `−frame.y × scale`, where `scale = 400 / (frame.w × 400)`, and the outer view has `overflow: "hidden"` and height `frame.h × scale × 400`.
  - `onTextHeight` is called with `layoutHeight / widthPx` on a `layout` event of a note.
  - No style in the rendered tree uses a colour that isn't in `tokens.light` (walk the JSON tree for `color`/`backgroundColor`/`borderColor`).
- [ ] **Step 2: Run** `npx jest src/plugins/journal/canvas/screens/canvas-page.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** `canvas-page.tsx` and `canvas-item-view.tsx`.
- [ ] **Step 4: Run** the tests, `npm test`, `npx tsc --noEmit` and `npx expo lint`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(journal): render the canvas page`.

### Task 6: Selection, gestures and the selection bar

**Files:**
- Create: `src/plugins/journal/canvas/screens/canvas-editor.tsx` (+test)

**Interfaces:**
- Consumes: Tasks 4–5; `useAppLock` (`@/screens/lock`); `useChanged`; `applyPinch`, `clampItem`, `carriedBy`.
- Produces: `<CanvasEditor day={DayKey} />`. It contains a Gesture Handler `ScrollView` (vertical) holding `<CanvasPage>` at the window width, with `renderItem`/`renderFrame` wrapping each node. Selection state is `{ kind: "item"; id } | { kind: "frame"; entryId } | null`. Gestures:
  - **Tap** on an item selects it. A tap on a frame's label or on empty space inside a frame selects the frame. A tap on empty paper clears the selection (`useTapGesture`; testIDs `canvas-tap-<id>` and `canvas-tap-paper`).
  - **Pan** with one pointer, enabled only on the selected item or frame (`usePanGesture`, `maxPointers 1`, testID `canvas-pan`). It translates live through shared values. At the end it calls `setTransform` (item) or `moveFrame` (frame, previewing `carriedBy` items with the same offset). A pan that starts anywhere else must not activate, so the ScrollView scrolls.
  - **Pinch + rotation** (`useSimultaneousGestures(usePinchGesture(...), useRotationGesture(...))`, enabled only while an item is selected, attached to the page content, testIDs `canvas-pinch` and `canvas-rotate`). It previews live. At the end it calls `setTransform(applyPinch(t, scale))` with `rotation + degrees`. Ignored for frames.
  - **Frame resize handle**: a knob at the selected frame's bottom-right corner, its own pan (testID `canvas-resize`), which calls `resizeFrame` at the end.
  - **Selection bar** (pinned under the page, above the tab bar). For an item: **To front**, **To back**, **Hide** (linked) or **Delete** (day item, opens `<InlineConfirm message="Delete this from the page?" confirmLabel="Delete" cancelLabel="Keep it">`), **Edit** (a day text note opens the note sheet from Task 7; a linked item does `router.push({ pathname: "/journal/edit", params: { id: entryId } })`), **Done**. For a frame: **Edit entry**, **Show hidden (n)** (only when n > 0), **Done**.
  - **Accessibility**: each item `accessible`, labelled (`"Photo, <type name>"`, `"Note: <first 60 chars>"`, `"<field label>: <value>"`, `"Photo"` for day photos), with `accessibilityActions` per D10 and `onAccessibilityAction` calling the service.
  - Selection clears when `locked` turns true or `day` changes (`useChanged`), and when the selected id is gone after a reload.

- [ ] **Step 1: Write failing tests** (`canvas-editor.test.tsx`, wrapped in `GestureHandlerRootView`, `expo-router` and `@/screens/lock` mocked as in `day-screen.test.tsx`):
  - Tapping an item shows the selection bar with **To front**. Tapping the paper hides it.
  - **To front** on the lower of two overlapping items makes its `z` the highest (read back through `load`).
  - Linked item: **Hide** hides it, and the frame's **Show hidden (1)** brings it back. Day item: **Delete** asks, **Keep it** keeps it, **Delete** removes it.
  - `fireGestureHandler(getByGestureTestId("canvas-pan"), [{ state: BEGAN }, { state: ACTIVE, translationX: 40, translationY: 80 }, { state: END, translationX: 40, translationY: 80 }])` on a selected item at `widthPx` 400 moves it by `(0.1, 0.2)`, and it is `touched`.
  - Pinch `scale 2` with rotation `π/2` on a selected item doubles `w` and adds `90°`.
  - The accessibility action `bigger` multiplies `w` by `1.1`, and `moveDown` adds `0.02` to `y`.
  - Linked item **Edit** pushes `/journal/edit` with the entry id.
  - "lock clears selection": select an item, set `mockLocked = true`, re-render; the selection bar is gone.
- [ ] **Step 2: Run** `npx jest src/plugins/journal/canvas/screens/canvas-editor.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** `canvas-editor.tsx`. Pixels to units: `units = px / widthPx`. Gesture `onEnd` callbacks run on the JS thread (`runOnJS`/`scheduleOnRN` per the installed Worklets API) before calling the service. Keep the live offset until the reload arrives so the item doesn't flash back.
- [ ] **Step 4: Run** the tests, `npm test`, `npx tsc --noEmit` and `npx expo lint`. Expected: all pass, 0 problems.
- [ ] **Step 5: Commit** `feat(journal): select, move, pinch, twist and layer canvas items`.

### Task 7: Adding to the page (the + sheet and note sheet)

**Files:**
- Create: `src/plugins/journal/canvas/screens/note-sheet.tsx`
- Modify: `src/plugins/journal/canvas/screens/canvas-editor.tsx` (+test)

**Interfaces:**
- Consumes: `addText`, `editText`, `addPhoto` (Task 4); `pickImages` (`../../pick-images`); `useMedia().importImage`; `<Sheet>`; `useAppLock`.
- Produces:
  - A round **+** button (`accessibilityLabel "Add to the page"`) at the bottom-right of the canvas. It opens a `<Sheet>` with three rows: **Entry** (`router.push({ pathname: "/journal/new", params: { day } })`), **Text note** (opens the note sheet), **Photo** (`pickImages(1)` → `importImage` → `addPhoto`).
  - New day items are placed at the centre of the visible part of the page: `{ x: 0.5, y: (scrollY + viewportPx / 2) / widthPx }`. The new item is then selected.
  - `<NoteSheet visible initial? onSave(body) onClose />`: a multiline `TextInput` (`accessibilityLabel "Note"`), **Save** (disabled while blank) and **Cancel**. Edit mode is prefilled.
  - The **+** sheet and the note sheet close when `locked` turns true (`useChanged`). Nothing is saved.

- [ ] **Step 1: Write failing tests** (in `canvas-editor.test.tsx`):
  - **+** → **Text note** → type "Rainy walk" → **Save**: a `text` item with body "Rainy walk" exists, centred at `x 0.5`, and is selected.
  - **Save** is disabled for whitespace.
  - Editing a selected note: **Edit** → change the text → **Save** updates it.
  - **+** → **Photo** with `pickImages` mocked to `["file:///cache/p.jpg"]` adds a `photo_day` item. With `[]` it adds nothing.
  - **+** → **Entry** pushes `/journal/new` with the day.
  - "lock closes the note sheet and clears selection": open the note sheet, type text, set `mockLocked = true` and re-render. The sheet is gone, the selection is cleared, and no item was added.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests, `npm test`, `npx tsc --noEmit` and `npx expo lint`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(journal): add text notes and photos to the canvas`.

### Task 8: Cards ⇄ Canvas toggle and the `day` param

**Files:**
- Modify: `src/plugins/journal/screens/day-screen.tsx` (+test), `src/app/(tabs)/index.tsx`

**Interfaces:**
- Consumes: `useCanvas().view/setView/subscribe` (Task 3), `<CanvasEditor>` (Task 6).
- Produces:
  - `JournalDayScreen({ initialDay?: DayKey })`. The tab route passes `useLocalSearchParams<{ day?: string }>().day`. When `initialDay` changes (`useChanged`) to a valid past day, the screen shows it, and today or a future day follows today. Invalid strings are ignored.
  - A segmented toggle in the header row (two pills, `accessibilityRole "tab"`, `accessibilityState { selected }`, labels "Cards" and "Canvas"). It shows the saved view and calls `setView` on press. In Canvas, the body is `<CanvasEditor day={day} />` and the "Add entry" bar is hidden (the canvas has its **+** with Entry). In Cards, the screen is unchanged.

- [ ] **Step 1: Write failing tests** (`day-screen.test.tsx`):
  - The default is Cards (existing tests still pass). Pressing **Canvas** shows the canvas (`canvas-tap-paper` exists), and a fresh render of the screen opens on Canvas.
  - `initialDay` set to yesterday shows yesterday's label.
  - The empty canvas shows "A blank page. Add an entry, a note or a photo."
- [ ] **Step 2: Run** `npx jest src/plugins/journal/screens/day-screen.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests, `npm test`, `npx tsc --noEmit` and `npx expo lint`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(journal): Cards and Canvas toggle`.

### Task 9: Frame view and the detail screen's canvas buttons

**Files:**
- Create: `src/plugins/journal/canvas/screens/frame-screen.tsx` (+test), `src/app/journal/frame.tsx`
- Modify: `src/plugins/journal/screens/entry-detail-screen.tsx` (+test)

**Interfaces:**
- Consumes: `load` (Task 3), `<CanvasPage crop>` (Task 5), `setView` (Task 3).
- Produces:
  - Route `/journal/frame?id=<entryId>` → `<FrameScreen id />`. It loads the entry's day (which reconciles, so a never-opened day gets its frame) and renders `<CanvasPage crop={frame}>` at the window width minus `2 × space.lg`, read-only, with the title set to the type name. Below it is **Open the day's canvas**, which does `setView("canvas")` and then `router.dismissTo({ pathname: "/", params: { day } })`. A missing entry shows `ENTRY_MISSING_COPY`.
  - Entry detail: two more buttons under the existing Edit/Delete row: **View as canvas frame** (`router.push({ pathname: "/journal/frame", params: { id } })`) and **Switch whole day to canvas** (`setView("canvas")` then `router.dismissTo({ pathname: "/", params: { day: entry.day } })`).

- [ ] **Step 1: Write failing tests:**
  - `frame-screen.test.tsx`: for a game entry, the frame screen renders its title and photos. A day note placed fully outside the frame isn't visible past the crop (assert the outer view's `overflow: "hidden"` and its height = `frame.h / frame.w × width`). An unknown id shows the missing copy. **Open the day's canvas** sets the view and calls `dismissTo` with the day.
  - `entry-detail-screen.test.tsx`: both buttons exist and route as above. **Switch whole day to canvas** persists `view = canvas`.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement**, then start Metro once on port 8082 (`npx expo start --port 8082`, without `CI=1`) to regenerate the typed routes, and stop it.
- [ ] **Step 4: Run** the tests, `npm test`, `npx tsc --noEmit` and `npx expo lint`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(journal): view an entry as its canvas frame`.

### Task 10: Device check, docs and outcome

**Files:**
- Modify: `CLAUDE.md` (folder map: `src/plugins/journal/canvas/`, the `/journal/frame` route, the `colors.canvas` tokens, and the gotcha "canvas `load` reconciles and never notifies; mutations notify"), `docs/superpowers/plans/2026-11-12-roadmap.md` (7 → 7a ✅ / 7b)
- Create: `docs/superpowers/plans/2026-12-03-plan-07a-outcome.md`

- [ ] **Step 1: Build and run on the emulator.** Start Metro on 8082 and launch the dev client (as in the project memory: `adb reverse tcp:8081 tcp:8082` and `tcp:8082`, then `am start … exp+selfjournal://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8082`). No native rebuild is needed.
- [ ] **Step 2: Check on the device**, recording each result in the outcome doc:
  1. A one-finger drag on paper scrolls; on the selected item it moves; it never scrolls sideways.
  2. Pinch and twist on a small selected item, with fingers away from it.
  3. Moving a frame carries a day note fully inside it and leaves one that crosses the edge.
  4. Edit an arranged entry's note text: it updates in place and nothing moves. Add a photo to it: it lands inside the frame.
  5. View as canvas frame crops at the frame edge. Switch whole day to canvas opens that day's canvas.
  6. Lock (PIN 2468) with the note sheet open: on unlock the sheet is closed and nothing was added. Check with `uiautomator dump --compressed`.
  7. In dark mode the paper and frames use the dark tokens.
  8. The same page on a second emulator size (`adb shell wm size 720x1280`, then `wm size reset`) keeps the same relative layout.
  9. TalkBack: a canvas item announces its label, and its actions list includes "Bigger".
- [ ] **Step 3: Write the outcome doc**: decisions D1–D10 as built, device results, deferred items, and **Must do at the start of Plan 7b** (the + sheet is the place for stickers, tape, doodles and GIFs; `kind` and `style` take new values without a migration; GIFs need a raw-bytes path in the media store, which converts to JPEG today; `gamification.unlocked` is the hook for achievement stickers).
- [ ] **Step 4: Run** `npm test`, `npx tsc --noEmit` and `npx expo lint`. Expected: all pass, 0 problems.
- [ ] **Step 5: Commit** `docs: Plan 7a outcome, CLAUDE.md canvas map`.
