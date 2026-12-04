# Plan 7a (Canvas and frames): outcome and handoff

*Completed 2026-12-03 on branch `plan-07a-canvas` (not merged, not pushed). The final whole-branch review (`cc916bc..c5184b7`) found nothing critical and one important issue (I1, rating and links ignored the page scale) and seven minors; its verdict was "ready to merge with fixes". The fix wave after it is below ("Final review and fix wave").*

**Status:** all 10 tasks done (commits `64688db..e6542fc`: the plan, then Tasks 1–9 from `3298768`; then Task 10's device fixes `70e279d..b497bcb` and the `docs:` commit). 1000 tests pass (108 suites), `tsc` is clean and `npx expo lint` reports 0 problems. Task 10 ran the 9 brief checks and the 4 checks the task reviews left for the device on the Android emulator (`Medium_Phone`, emulator-5554, 1080×2400 at 420 dpi, Metro on 8082, no native rebuild). All pass after the fixes below; three points can't be judged on the emulator and need a real phone (see "Not checkable on the emulator").

Task 10 was run twice. The first run was cut off after four fixes (`70e279d`, `c04a96b`, `ac116a8`, `e090974`) and recorded no results. The second run (Ruling R8) kept those commits, redid every check and wrote this document.

## Device fixes in Task 10

| Commit | What the device showed | Fix |
|---|---|---|
| `70e279d` | (From the Task 9 review.) If the saved view can't be read, the day showed no body at all. | `view()` rejecting falls back to Cards; a later failed reload keeps the view that is showing. |
| `c04a96b` | A sideways swipe across an item selected it: a Gesture Handler tap has no distance limit by default. | Every select or deselect tap (paper, item, frame, selected-frame surface) has `maxDistance` 10 pt (`TAP_MAX_DISTANCE`). |
| `ac116a8` | A second finger that landed a moment after the first lost the pinch: the page scroll had already started and can't be interrupted. | The scroll runs `simultaneousWith` the pinch and the twist. A one-finger drag on the selection still wins (`requireToFail`). |
| `e090974` | The frame view drew frames and items that lie wholly outside the frame, invisibly; TalkBack still read them. | With `crop`, `CanvasPage` leaves out frames and items whose (rotated) bounds don't overlap the crop. `overlaps` / `rectsOverlap` in `geometry.ts`. |
| `cc528fc` | **An item selected by a tap could not be dragged.** The drag never even began (no `onBegin`), so the page didn't scroll either. An item selected as it was added could be dragged, and so could a selected frame. Cause: selecting wrapped the item in `<GestureDetector gesture={pan}>`, and React reused the item's existing tap detector for it (same component type in the same place), so a mounted detector was handed a different gesture. On Android that detector never got a touch again. | The item's two detectors are keyed (`key="tap"`, `key="pan"`), so selecting mounts a fresh drag detector. A test checks that the drag's detector is a new host view, not the tap's (it fails without the keys). Gotcha added to CLAUDE.md. |
| `4617b56` | With `ac116a8`, the page scrolled along with a pinch or twist, following one finger: 73 px during a vertical pinch, 197 px with a staggered second finger. | While pinch or twist runs, the editor sets `scrollEnabled={false}` on the page (state `twisting`, set from the gestures' activate and cleared when the last one ends). After the fix: 0 px for a pinch, 41 px for the synthetic staggered case (the lag before the state reaches the native scroll view), and the pinch still works. |
| `b497bcb` | The day header ran off the screen. At 1080 px wide, a past day's Today pill was cut at the right edge; at 720 px the Canvas tab and Today were off screen entirely, so the view couldn't be switched. | The header wraps: the day navigation is one group, the toggle and Today another with `marginLeft: "auto"`, so on a narrow screen they move to a second line on the right. Today's header (no Today pill) is unchanged at 1080 px; a past day's header now takes two lines on this phone. |

## On-device results

Run on 2026-12-03 on emulator-5554 with the dev client and Metro on 8082. Test page: Sat, Nov 28, with four entries (How was the day, Game cleared with a photo, Feelings, Outing / place) and day text notes. Screens were read with `uiautomator dump --compressed` and screenshots, and driven with `adb shell input` for one finger and `sendevent` on `/dev/input/event1` (multi-touch protocol B) for two fingers and for TalkBack gestures. Checks 1–5 and 7–9 ran without a PIN so screenshots work; check 6 ran with PIN 2468.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | One-finger drag on paper scrolls; on the selected item it moves; it never scrolls sideways | **Pass after `cc528fc`** | Paper drag at x = 20 scrolled the page 251 px; the selected note stayed selected. Drag on the selected note ("Hi", 540 → 400, 1023 → 1500) moved it to `[143,1401]` from `[270,969]` with no scroll. Horizontal swipes on the paper and across an unselected text item: no horizontal movement, no scroll, no selection change. Before `cc528fc`, items selected by a tap (Hours played, the Feelings text, a note) did not move at all; after it, a tap-selected linked field and a tap-selected photo move. |
| 2 | Pinch and twist on a small selected item, fingers away from it | **Pass after `4617b56`** | Note shrunk to 200 × 68 px, then two fingers at (540, 800), r 100 → 200 px, 0° → 45°: the note grew and turned about 45°; the page did not move. Staggered second finger (first finger moved 80 px first): the pinch still applies. |
| 3 | Moving a frame carries a day note fully inside it and leaves one that crosses the edge | Pass | "Second" moved to cross Game cleared's right edge (right 1103 > 1037). Frame selected by a tap on its empty space, dragged 220 px down starting on the "Celeste" title (a linked item inside it): frame +192 px, Celeste, Hours and "Third" (fully inside) +193 px, "Second" unchanged, page not scrolled. This also covers the Task 7 check "drag starting on a linked item inside a selected frame moves frame and item, no scroll". |
| 4 | Edit an arranged entry's note text: updates in place, nothing moves. Add a photo: it lands inside the frame | Pass | How was the day text "…to the bakery and back." → "…to the market and back." (same length): text shows the new words, every frame and item bound identical before and after. Added a photo in the entry form: a "Photo, How was the day" item at `[81,620][372,844]` inside the frame; the frame grew from bottom 654 to 888 and every frame below moved down by the same 234 px (R6). |
| 5 | View as canvas frame crops at the frame edge; Switch whole day to canvas opens that day's canvas | Pass | Game cleared → View as canvas frame: the photo (crossing the left edge) and "Second" (crossing the right edge) are cut at the frame edge; the Feelings frame overlapping its bottom shows only the overlapping part. "Open the day's canvas" and, from the entry, "Switch whole day to canvas" (with Cards saved) both open Sat, Nov 28 in Canvas. |
| 6 | Lock with the note sheet open; on unlock the sheet is closed and nothing was added | Pass | PIN 2468 set. + → Text note, typed "Not to be kept", Home at 21:33:04, back at 21:33:50 (past the 30 s grace). Compressed dump: only "Welcome back", the PIN digits, Unlock, Forgot PIN? (and the dev-client Tools button). A full dump had no "Not to be kept" and no note field. After the PIN: the canvas, no sheet, still three notes. |
| 7 | Dark mode: paper and frames use the dark tokens | Pass | `cmd uimode night yes`. Pixels on the canvas: paper `#2A251D`, dot `#3A3328`, frame line `#6E6250`, photo mat `#EDE6D8`, note ink `#F1EAD9`, all equal to `tokens.dark.canvas`. Restored with `night no`. |
| 8 | Same page at `wm size 720x1280` keeps the same relative layout | Pass (canvas) / header fixed in `b497bcb` | Frame x 29/720 = 0.040 vs 43/1080; text slip 57–663/720 = 0.079–0.921 vs 84–996/1080 = 0.078–0.922; photo 0.075–0.346 vs 0.075–0.344; Game cleared frame top 0.874 vs 0.873 page widths; the text wraps at the same word. The header did not fit (Canvas tab and Today off screen), fixed as above and re-checked at both sizes. `wm size reset` after. |
| 9 | TalkBack: a canvas item announces its label, and its actions include "Bigger" | Pass | TalkBack on (with "Display speech output"), swipe navigation to the first item: spoken "How was the day?: A quiet day with a long walk by the river and cocoa after." TalkBack menu → Actions lists Move up, Move down, Move left, Move right, Bigger, Smaller, Rotate, To front, To back, Hide (10). Choosing Bigger made the slip visibly larger. TalkBack turned off after; speech output setting restored. |

Extra checks the task reviews left for the device:

| From | Check | Result |
|---|---|---|
| Task 6 | Pinch cancelled if the scroll claims the first finger | Pass after `ac116a8` + `4617b56` (check 2). |
| Task 6 | One-frame jump on release | Not checkable here (see below). No stuck or doubled offset: after every drag, pinch and frame move, the item sits where the stored position puts it, and deselecting doesn't move it. |
| Task 7 | Select a frame, drag starting on a linked item inside it: frame and item move, no scroll | Pass (check 3). |
| Task 8 | Header row overflow with the toggle on narrow screens | Failed, fixed in `b497bcb` (check 8). |

### Not checkable on the emulator (needs a real phone)

- **One-frame jump on release.** `screenrecord` on this emulator captured 5 frames in 4 s, and its raw-frame mode about 2 frames a second, so a single-frame glitch can't be seen. Screenshots after release never showed an offset.
- **Explore by touch on canvas items.** With TalkBack on, a synthetic touch on an item didn't move TalkBack focus (focus stayed on the screen title), while swipe navigation reached every item. It may be the synthetic touch or the labelled boxes being `pointerEvents="none"`; check by touch on a phone.
- **The page's drift at the start of a pinch.** With the scroll lock the synthetic staggered case still moved 41 px before the lock took hold (one JS round trip). A real pinch's fingers move less in that time; check that it feels still.

### Other things seen on device

- A drag starts about 10 pt behind the finger: Gesture Handler measures the pan from where it activates, not where the finger landed.
- The frame view cuts the frame's own label (drawn just above the frame) in half at the top edge; the screen title already names the entry type.
- TalkBack stops on the page's ScrollView between the header and the first frame and reads every frame label in a row ("How was the day. Game cleared. Feelings. Outing / place"); the frame label texts aren't hidden from it.
- On the test day, a day note ("Hi") drew beneath the Feelings text item it overlaps although it was added later. Not reproduced: after a relaunch "Second" and "Third" still drew above the Game cleared photo, and nothing in reconcile writes `z`. Most likely a stray To back during the run's mis-taps.
- Tooling: `adb shell screenrecord --output-format=frames` ignores `--time-limit` and keeps writing after the file is deleted. It filled the emulator's `/data` (10 GB) during this run, so SQLite writes failed with "database or disk is full" (seen once, as the calm canvas warning). Killing it freed the space. Use mp4 recordings, and `pkill -f screenrecord` after.
- The emulator data now holds: no PIN (removed after check 6 for a recording, as it was found at the start of this run), Sat, Nov 28 with the four test entries and notes "Second", "Third", "Hi"; today's page from the first run.

## Final review and fix wave

The final whole-branch review (read-only, `cc916bc..c5184b7`) found no critical issue, one important one and seven minors. The fix wave:

| Finding | Commit | Change |
|---|---|---|
| I1: rating stars and link chips had fixed dp sizes inside a page-unit box, so a pinch or TalkBack Bigger/Smaller only changed the outline, and the game template's five stars overflowed a 0.3-wide box on a 360 dp phone. | `e4714d5` | Stars are `item.font × widthPx`, capped so the row of five with its gaps fits `item.w`; chips' text, padding and gaps scale from `item.font × widthPx`. The links item has automatic height and reports it (D6). `Rating`'s `size` and `LinkChips`' `fontSize` are optional, so Cards are unchanged. Tests: a rating pinched ×2 (and on a page twice as wide) has stars and gaps twice the size; a narrow rating's row fits its width; chips pinched ×2 double; the links item reports its height. |
| M1: the twisting scroll lock was a counter; one lost end left the page unscrollable and every later pinch unsaved. | `5a0a443` | Pinch and twist each set their own flag (idempotent; an end without a start is ignored). The lock is derived: `scrollEnabled={!(twisting && selection?.kind === "item")}`. A lock or day change (the existing `useChanged` blocks) clears `twisting` and starts a new round that drops any flag left on. Tests: after a pinch and twist whose ends never arrive, a lock or a day change leaves the page scrollable and a later pinch alone is saved; deselecting unlocks the page. |
| M2: a tap on the selected frame's surface could select an item that draws nothing (an emptied field, links with none left). | `efed399` | The surface's hit test skips items whose TalkBack label is null (the same predicate as `itemLabel`). Test with an emptied field under the tap: the frame stays selected. |
| M7: the structural editor tests read Gesture Handler's Jest internals. | `f9a1d3d` | A comment names them (`handlerTags`, `handlerTag`, `config.maxDist`, `gestureRelations`). |
| M6 + T5 trivia | `c21cb55` | `geometry.test.ts` comment arithmetic (y 0.71–1.11); `PixelRatio` spy restored in `finally`; "at or below" comment. |
| M3, M4, M5, M6 (doc) | this doc | M5 recorded as a deliberate deviation; M3 and M4 deferred; commit range, "three points", T9 line and the review result fixed. |

After the fix wave: 1008 tests pass (108 suites), `tsc` is clean and `npx expo lint` reports 0 problems.

**Device look (I1), emulator-5554, Metro 8082, Today's page, game entry "4 of 5" rating, default size:** the five stars fill the 0.3-wide rating box (box 324 px wide on the 1080 px screen, row about 310 px, stars about 54 px = 0.05 × 411 dp). After selecting the rating and a synthetic two-finger pinch (`sendevent`, fingers 200 → 400 px apart; Gesture Handler reported about ×1.4), the box grew to about 460 px and the stars to about 75 px, in proportion: the stars scale with the pinch. The links item was not looked at on the device: no test day has an entry with links, and making one (a Habits win or Recovery note) wasn't quick; its scaling and height report are covered by `canvas-page.test.tsx`. The test data keeps the pinched rating. Check 8 (the same page at 720 × 1280) was not re-run for the rating; the widthPx test covers it.

## Decisions as built

| # | Decision | As built |
|---|---|---|
| D1 | Canvas rows are created lazily by `load(day)` (reconcile); `journal.remove` deletes the entry's frame and linked items in its own transaction. | As planned (`reconcile.ts`, `canvas-service.ts`, `journal-service.ts`). |
| D2 | Page units, page width = 1; rect is the unrotated box, rotation about its centre; a new frame `x 0.04, w 0.92`, `0.06` below the lowest content, or at `y 0.04`. | As planned (`PAGE_MARGIN`, `FRAME_GAP`, `newFramePosition`). |
| D3 | Clamps: item `w` 0.08–1.2 with aspect kept, centre x 0–1, `y ≥ 0`, rotation (−180, 180]; frame `w` 0.3–1, `h ≥ 0.15`, `x` 0–(1 − w), `y ≥ 0`. | As planned (`clampItem`, `clampFrame`); `normaliseRotation` returns 0, not −0. |
| D4 | Fonts title 0.07, note 0.042, tag 0.038, rating 0.05, links 0.036, day note 0.045; chars per line `floor(w / (font × 0.52))`, line height × 1.35, padding 0.02 a side. | As planned (`text-size.ts`). |
| D5 | Untouched frame: every `load` re-arranges its linked items and (unless `sized`) its height, writing only differences > 0.001; touched frame: only new linked items, at `freeSpot`. | As planned, plus R6/R6a: a frame that grows pushes later frames and the items below its old bottom down by the same amount; linked items of an untouched frame move only with their frame. Growth only: a frame that shrinks leaves a gap. |
| D6 | Text items report their rendered height (`reportHeight`, threshold 0.002, never sets `touched`); templates reuse a stored height when the row's `w` matches within 0.001. | As planned (R5: an edit at the same width keeps the stored height until the item re-reports). Seen on device: an edit and a re-measure settle without anything moving. Since the fix wave the links item reports its height too (I1). |
| D7 | `toFront` / `toBack` only; frames have no `z` and draw beneath items. | As planned. |
| D8 | Journal setting `view` (`"cards"` default or `"canvas"`) through `CanvasService.view()/setView()`, which notifies. | As planned, plus `70e279d` (an unreadable view shows Cards) and no body until the view loads (Task 8 review). |
| D9 | Canvas photos load `thumb` when on-screen width × pixel ratio ≤ the limit, else `full`. | Limit **640** device px (`THUMB_MAX_PX`), not the plan's 400 (Task 5 fix round). |
| D10 | TalkBack actions on an item: move by 0.02, bigger/smaller × 1.1, rotate +15°, to front, to back, hide (linked) or delete (day item). | As planned, plus a "Select" action (`activate`, TalkBack's double tap). Checked on device (check 9). |

## Decisions made during the build (check these)

| # | Decision | Why | If wrong |
|---|---|---|---|
| R1 | Task 1's `fullyInside` test uses a 0.2 × 0.2 item at (0.28, 0.1) in frame (0, 0, 0.5, 0.5). | The plan's numbers were arithmetically wrong. | None, test only. |
| R2 | Crop renders the page at `pagePx = widthPx / crop.w`, translated by (−crop.x · pagePx, −crop.y · pagePx), height `crop.h · pagePx`. | The plan's formula dropped `widthPx`. | Task 9's test catches it. |
| R3 | Task 6 added Edit for linked items (opens the entry form); Task 7 added Edit for day text notes (note sheet). | Avoids a forward dependency. | None. |
| R4 | `CanvasEditor` shows "A blank page. Add an entry, a note or a photo." when a day has no frames and no items. | No task named the component. | None. |
| R5 | A text edit at the same width keeps the stored height until the item re-reports it. | D6's intended loop. | One extra render pass after an edit. |
| R6 / R6a | Frame growth pushes later frames and the items below the old bottom down by the same amount; an untouched frame's linked items move only with their frame. | Keeps a longer note from overlapping the next frame and keeps `load` idempotent; spec §6.4 is silent. | A page shifts more than expected. |
| R7 | A selected frame draws its drag surface and resize knob above the items it carries, so a drag that starts on one of them moves the frame. A tap on that surface selects the item under the finger. | Gesture Handler stops at the first view hit; without it a drag on an item inside the selected frame scrolled. | A drag that starts on an item inside the selected frame moves the frame; to move the item alone, tap it first (or tap Done). |
| R8 | Task 10 was redone from scratch, keeping the first run's four fixes. | The first run recorded no results. | Repeated checks. |
| T10-1 | The header wraps onto a second line when it doesn't fit (`b497bcb`). On a 411 dp phone a past day's header takes two lines; today's still takes one. | Something had to give; wrapping keeps every control reachable and leaves the layout alone when it fits. | A different header layout (e.g. the toggle always on its own row, or icons). |
| T10-2 | The page doesn't scroll while two fingers pinch or twist an item (`4617b56`). | The scroll runs alongside the pinch (so a late second finger still pinches) and would otherwise follow one finger. | Someone who wants to scroll with two fingers while an item is selected can't; one finger still scrolls. |
| M5 | On the canvas the day screen hides the "Add entry" bar; an entry is added from the canvas's + → Entry. Spec §8 says "Add entry stays on both" views; this deviation is deliberate (plan Task 8, recorded after the final review). | Plan Task 8: the canvas has its own + with Entry. | One more tap to add an entry on the canvas; bring the bar back if that matters. |

Also beyond the plan: `canvas-editor.tsx` was split into `canvas-nodes.tsx`, `selection-bar.tsx` (Task 7) and `add-sheet.tsx` (Task 8); `__mocks__/react-native-worklets.ts` (Task 6, `scheduleOnRN` only) lets Jest run the editor's gesture callbacks.

## Deferred findings

From the task reviews (minor, not fixed; triaged by the final review):
- T2: the rating item's height is a literal (`font × 1.35 + 0.03`; it scales with a pinch, and since I1 the stars are sized from `font` inside it, so it is left as is); no test pins the tilt rule; an extra GAP when an entry has no photos; Task 2's tests were written after the code (no RED run).
- T4: the aspect test can't tell a real 4:3 photo from the 4:3 fallback; no `isFinite` guards on `setTransform` / `moveFrame` / `resizeFrame` (inputs come from gestures and TalkBack with a positive width; a NaN would hit `NOT NULL` and reject); `showHidden` on an unknown entry still notifies (one harmless reload); `addPhoto` doesn't check the media is pending (see "Must do at the start of Plan 7b"); R6 is growth-only (a frame that shrinks leaves a gap), accepted; a "compact page" action could come later.
- T5: `CanvasPage` relies on `load`'s z order and doesn't sort; a duplicate key in the `renderItem` fragment; the crop test reads `children[0]`; no RED captured. (The "at or below" comment and the `PixelRatio` spy's `finally` were fixed in `c21cb55`.)
- T6: the live offset can flash when an item is reselected while a write is pending; array field labels; the "pan does nothing" test is weak; the worklets mock's comment.
- T7: `select()` after an async add doesn't re-check that the item still exists.
- T8: `setView` failing leaves the optimistic toggle state.
- T9: `frame-screen.tsx` imports `ENTRY_MISSING_COPY` from the detail screen; import order; no double-tap guard on "Open the day's canvas" / "Switch whole day to canvas".
- T9: the frame test lacked an outside-note case. **Closed** by `e090974`: `canvas-page.test.tsx` checks that the frame view leaves out notes and frames wholly outside the crop.
- Closed by the final review: T1's `normaliseRotation(-360)` returning −0 (fixed in Task 4); T2→T3's measured height at the same width and the fallback title (done); Task 10's parked #1–#5 (fixed in the fix wave below, or a comment for #5).

From the final review (minor, not fixed):
- **M3:** a tag shows a bare number ("62", not "62 h" as in the spec's sketch), as Cards do. Goes with Plan 7b's template variation (a field label or a unit).
- **M4:** if an entry is deleted while `load` is between reading and writing, the plan's frame insert fails the FK (the load rejects and logs) or its linked items land as orphans. Both heal on the next `load`, which the journal's own notify starts at once. Nothing in 7b should assume an item always has a live entry.

From Task 10's device run (see above):
- **K1:** explore by touch on canvas items, the one-frame jump, and the pinch-start drift need a real phone.
- **K2:** a drag starts about 10 pt behind the finger (pan activation).
- **K3:** the frame view cuts the frame's label in half at the top.
- **K4:** TalkBack stops on the page ScrollView and reads all frame labels there. Cheap fix: `importantForAccessibility="no"` on the label `Text` in `FrameView` (the frame's hit view already says "Frame, <name>").

## Must do at the start of Plan 7b

- `addPhoto` must check that the media id is pending (not yet committed) before stickers or GIFs add new callers. Passing an entry's photo id today would let `removeDayItem` delete that entry's photo.
- The + sheet (`screens/add-sheet.tsx`) is the place for stickers, tape, doodles and GIFs. New day items are added like `addText` / `addPhoto`: centred on the visible part of the page, on top, then selected.
- `journal_canvas_items.kind` and `style` take new values (`sticker`, `tape`, `doodle`, `gif`; variation in `style` JSON) without a migration. Add the kinds to `types.ts`, `CanvasItemView`, `itemLabel` (TalkBack) and the selection bar's Delete.
- GIFs need a raw-bytes path in the media store: `importImage` converts to JPEG today, which would drop the animation.
- `gamification.unlocked { achievementId, pluginId, tier, day }` is the hook for achievement stickers (Life stats' rank trophies fire it too, with `quiet` set).
- Gesture Handler: keep each `GestureDetector`'s gesture fixed (key them; see CLAUDE.md). A new draggable kind should reuse `ItemNode`, which already does this.
- Re-check K1 on a real phone, and decide on K3 and K4 before adding more item kinds.
