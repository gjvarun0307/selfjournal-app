# Plan 7b (Canvas decorating kit): outcome and handoff

*Completed 2026-12-04 on branch `plan-07b-canvas-kit` (not merged, not pushed). Plan: `2026-12-04-plan-07b-canvas-kit.md`; design: `specs/2026-12-04-canvas-kit-design.md`. The whole-branch review has run; its fixes are in "Final review fix wave" below.*

**Status:** all 13 tasks done (commits `9d6d764..` this doc: the plan, then Tasks 1–12 `32d1e6f..03dc2ee`, then Task 13's device fixes `7644133..d6beb9d` and this `docs:` commit). 1140 tests pass (121 suites), `tsc` is clean and `npx expo lint` reports 0 problems. Task 13 ran on the Android emulator (`Medium_Phone`, emulator-5554, 1080×2400 at 420 dpi, about 411 dp wide) with a fresh `npx expo prebuild --clean` build installed by `adb install -r` and Metro on 8082. Five things failed on the device and are fixed below; three can't be judged on this emulator and need a real phone.

## What was built

| Task | Commits | What |
|---|---|---|
| Plan | `9d6d764` | The plan (design `cb8ded7`). |
| 1. The 7a handoff | `32d1e6f` | `addPhoto` refuses media that isn't pending (`isPending`); K4: the frame label is quiet for TalkBack; K3: the frame view doesn't draw the frame's own label. |
| 2. Stickers contribution | `8593d04` | `src/core/stickers/types.ts` (`StickerDef`, `StickerContribution`, `StickerSource`), `ctx.plugins.stickerSources()`; Gamification offers its unlocked achievements (newest first, with tier and unlock day). |
| 3. Sticker items, variation setting | `28d294e` | Item kinds `sticker`, `tape`, `doodle`, `gif` with their `style` fields and TalkBack labels; `addSticker`; `variation()` / `setVariation()`. |
| 4. Sticker tray | `1223339` | `<StickerTray>`: Pack (about 60 emoji in 5 groups, plus Recent from `sticker.recent`) and Achievements ("Earned this day" first, tier rings); unlock banner line "Added to your sticker tray.". |
| 5. Washi tape | `6c71a34` | `canvas.tape` tokens (6 colours, light and dark), `tapePath` (torn ends), `<TapePicker>`, `addTape`. |
| 6. GIF media path | `b7647ea` | `importGif`: magic-byte check, 8 MB cap, raw encrypted bytes as `full`, a first-frame JPEG `thumb`, `mime` `image/gif`, its own decrypted cache of 4. |
| 7. GIF items | `ca57405` | `addGif`, `<GifView>` (animates only while visible and without reduced motion), the picker's copy for a non-GIF and a too-big GIF. |
| 8. Doodle data | `6b71025..d6d88c8` | `doodle.ts`: RDP thinning, the 4000-point cap, box from stroke bounds, points relative to the box, `parseDoodle`, `strokePath`; fix: small doodles keep their drawn size. |
| 9. Draw mode | `2ba68e6` | `<DrawLayer>` (5 inks, 3 sizes, Undo, Cancel, Done), page scroll off while drawing, `addDoodle`, `<DoodleView>`. |
| 10. Handwriting font | `afd8f22..7472c95` | Patrick Hand bundled with the `expo-font` config plugin, `tokens.fontFamily.hand`, note sheet Handwritten / Plain, linked note slips in hand, per-face width factor; fix: `app.json` keeps to the font plugin. |
| 11. Variation data | `9e01c19`, `6ff04b5`, `8a8721b` | `seededRandom(entry.id)`: photo and slip tilts, photo tape and corner stickers for types that declare `canvas.corners`, number-field `unit`; corners on untitled types go on the first note slip. |
| 12. Variation on screen | `6dfa20a..03dc2ee` | Photo tape and corner stickers drawn on linked items, units on tags and Cards, the "Vary layouts a little" switch in the + sheet; fix: the switch rolls back on a failed save and keeps an early toggle. |
| 13. Device check | `7644133..d6beb9d`, this doc | Five device fixes (below) and this outcome. |

## Device fixes in Task 13

| Commit | What the device showed | Fix |
|---|---|---|
| `7644133` | On light paper the sticker's white halo was barely visible, so a sticker didn't read as a cut-out (the ledger had left the drop shadow to this check). A shadow offset downwards was cut off in a straight line below the glyph: Android clips an emoji's offset text shadow. | The glyph is stacked over three white-halo copies of itself (a solid white edge) and one copy at 0.5 opacity with a wider `scrim` shadow, not offset (a soft shadow all round the cut-out). Each layer reaches `3 × edge` past the box and pads its text by as much, so no shadow is clipped. Only the top glyph is read by TalkBack. Checked in light and dark: a white edge with a soft grey outline on cream; a light edge on the dark paper (the shadow is invisible there, as expected). |
| `58974e8` | With gesture navigation, a stroke that starts at the screen's left edge became Back: the Journal tab is a tab root, so the app closed and the drawing was lost. | While drawing, Back never discards a drawing: with strokes it does nothing (Cancel and Done are on screen), with none it leaves draw mode. The edge swipe still leaves the few points drawn before the system took the gesture as a short stroke, which Undo removes. |
| `eeee1e9` | At a scroll clamped at the bottom with the selection bar showing, entering draw mode unmounted the bar; the page grew and the scroll view clamped its offset back (191 px here). The draw layer kept the old offset, so the doodle landed 191 px below where it was drawn. | While drawing, `onScroll` updates the drawing's top (the page can't scroll in draw mode; this only follows the clamp). Re-checked on the device: the stroke and the saved doodle sit at the same y (950–962 px). |
| `de3a5e3` | A corner sticker drawn inside a note slip's top-right corner covered the end of its first line ("marke✨"). | The corner is centred on the box's top-right corner, half outside it. Re-checked: the whole line shows and the sticker sits on the slip's corner. |
| `d6beb9d` | At about 360 dp (`wm density 480`), the draw toolbar's one wrapping row left "Thick" alone on a second line. | Inks and sizes are two unbroken groups in a wrapping row: at 360 dp the five inks take one line and the three sizes the next; at 411 dp all eight fit one line. |

## On-device results

Run on 2026-12-04, emulator-5554, dev client, Metro on 8082. Screens were read with `adb exec-out screencap` while app lock was off and `uiautomator dump --compressed` throughout; one finger was driven with `adb shell input` (`swipe`, `motionevent`), two fingers with `sendevent` on `/dev/input/event1`. Test files were made locally with Pillow (no downloads): two small animated GIFs (8 and 6 frames), a 19.6 MB animated GIF, a PNG renamed to `.gif`, and a JPEG photo, pushed to the emulator.

### Spec §7

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Sticker die-cut look in light and dark | **Pass after `7644133`** | Before: in light, the halo was a faint glow; in dark, a soft light glow. After: a clear white edge and soft outline in light, a light edge in dark, on both a pack sticker (Blossom) and an achievement sticker (First page, bronze ring). |
| 2 | Tape translucency over a photo | Pass | A sky strip over the test photo: the photo's sky, sun and hill show through the strip and its stripes. A butter strip on paper is faint but visible. |
| 3 | Drawing feels immediate, no page scroll | Pass (as far as the emulator shows) | A 3 s swipe screenshotted at 1.5 s shows the stroke drawn up to the finger; the finished stroke runs exactly from the start to the end point; the note under it didn't move. "Immediate" as felt needs a real phone (below). |
| 4 | A doodle pinched ×2 stays sharp | Pass | Two-finger pinch (`sendevent`, 300 → 600 px apart) grew a doodle 712 → 1065 px wide (×1.5: it reached the 1.2 page-width cap). After the pinch it redraws from its vector data: crisp edges and round caps at the new size, the stroke width scaled with it. |
| 5a | A GIF animates | Pass | Three screenshots in a row show different frames ("frame 5", "frame 7"; region hashes differ). |
| 5b | It stops with "Remove animations" | Pass | With `transition_animation_scale`, `window_animation_scale` and `animator_duration_scale` at 0 (what the accessibility switch sets) and an app restart, the GIFs show their still "frame 0" thumb across three screenshots. Note: `animator_duration_scale` 0 alone (the developer option) does not count: Reanimated's `useReducedMotion` reads `transition_animation_scale`. |
| 5c | A 4-GIF page scrolls smoothly | **Not checkable here** | This emulator renders with SwiftShader (software). `gfxinfo` for three up-and-down scrolls: the 4-GIF page drew 39 frames (50th percentile 450 ms), a page without GIFs (Sat, Nov 28) 72 frames (93 ms); both 97–100 % janky. The halving is a hint to check on a phone. Memory: total PSS 627 MB with the 4 GIFs vs 642 MB on the other page (dev build), so no visible cost from 4 small GIFs. |
| 6 | Handwriting font renders and fits its measured box | Pass | Day notes and linked note slips render in Patrick Hand; text sits inside its slip. Estimate vs measured (w 0.5, day-note font): 95 chars 4 lines (estimate 4), 94 chars 4 (4), 99 chars 4 (4), 149 chars 5 (estimate 6). The estimate is right or one line over, never under; the measured-height loop then shrinks the box. `CHAR_WIDTH.hand` 0.42 kept. |
| 7 | Variation on vs off on the same entry | Pass | Sat, Nov 28. On: "How was the day" has a ✨ corner on its note slip, lilac tape on its photo, slight tilts. Off: no corner, no tape, the fixed tilts. Game cleared (a touched frame) is the same in both, as specified. Switch turned back on. |
| 8 | An achievement unlocked before 7b is in the tray | Pass | Achievements tab: Ten pages, Picture this, First page, Better late than never, First tick, Something to grow, each with a bronze ring. The Me tab dates them Dec 2–3, before this branch. |
| 9 | Locking during draw mode discards strokes | Pass | PIN 2468 set; two strokes drawn on Nov 28; Home at 18:17:31, back at 18:18:10 (past the 30 s grace). Locked: the compressed and a full dump show only the PIN screen (no Undo, Done or ink buttons). After the PIN: the canvas, not draw mode, and no doodle added. PIN removed afterwards. |
| 10 | TalkBack labels for each new kind | Pass (labels) | Dump: "Sticker, Blossom", "Sticker, First page (bronze)", "Washi tape, sky", "Washi tape, butter", "Doodle", "GIF". Tray: "Sticker, Blossom" … for the pack, "Sticker, Ten pages (bronze)" … for achievements; swatches "Washi tape, rose" … "kraft"; draw toolbar "Ink", "Blue", … "Thin", "Medium", "Thick". The item actions (shared `ItemNode`) weren't re-driven with TalkBack on; Jest covers them and 7a checked them on the device. |
| 11 | 7a's K1 on a real phone | **Not checkable** | No phone was available. Still open (below). |

### Security

| Check | Result | Evidence |
|---|---|---|
| DB encryption | Pass | `head -c 16 files/SQLite/selfjournal.db \| xxd` → `649c 9943 574f 9eb6 …`, not "SQLite format 3". |
| No decrypted GIF or image on disk | Pass | `ls -R files cache`: `files/media` holds only `<id>.full` / `<id>.thumb` (9 pairs: photos and the 4 GIFs); none starts with `GIF8`, `FFD8` or the PNG signature. `cache/ImagePicker` and `cache/ImageManipulator` are empty; the refused 19.6 MB GIF and the PNG-as-GIF left nothing. The rest is the dev launcher's bundle, the font asset and an empty http-cache journal. |

### Items the task reviews left for the device

| From | Check | Result |
|---|---|---|
| Task 3 | Sticker halo look (no drop shadow), light and dark | Failed, fixed in `7644133` (§7 #1). |
| Task 5 | Torn-edge symmetry of the tape | Pass, no change. The ends mirror each other left to right; top corners are inset and bottom ones flush, so the top edge is a few px shorter. At 3× zoom it reads as torn tape. |
| Task 12 | Corner sticker over title or slip text | Failed on a note slip, fixed in `de3a5e3`. No title corner was drawn on the test page (the 50 % roll and a touched frame), so the title case was judged from the same code path. |
| Task 9 | A single tap in draw mode saves a dot | Pass. A tap with the green thin pen drew a dot, and Done saved it inside the doodle's box. |
| Task 9 | A stroke near a screen edge triggers Back | Failed (the app closed), fixed in `58974e8`. |
| Task 9 | Doodle offset after the selection bar unmounts at a bottom-clamped scroll | Failed (191 px), fixed in `eeee1e9`. |
| Task 10 | `CHAR_WIDTH.hand` against the measured height | Pass, 4 samples (§7 #6); 0.42 kept. |
| Task 7 | A GIF animates, and goes still off screen until a scroll ends | Pass. Two GIFs scrolled into view under a held finger (`motionevent` DOWN/MOVE, no UP) stayed on their still thumb across six screenshots; after UP they animated. |
| Task 9 | Draw toolbar at about 360 dp | Failed ("Thick" alone on a line), fixed in `d6beb9d`. |

### Other things seen on the device

- The + sheet's "Vary layouts a little" switch, the sticker tray, the tape picker and the note sheet's Handwritten / Plain all work, and both GIF refusal lines show with the spec's copy.
- On this emulator (API 37) `pickGif`'s `legacy: true` still opened the system photo picker (Photos / Collections). The pushed GIFs were listed because Downloads is indexed by MediaStore, and the picked GIFs kept their animation (the picker didn't transcode them). Whether a GIF that MediaStore doesn't index can be chosen wasn't checked.
- A new tape strip can land almost level (one test strip came out at about 0°, the next at about 4°): the tilt is random in −12°…12°.
- The selection bar for a day text note (To front, To back, Delete, Edit, Done) wraps Done onto a second line at 411 dp (7a's bar; not new).
- The tape picker's swatches were 147 × 84 px (56 × 32 dp), under the 48 dp target; fixed in the final review fix wave.
- Tooling: `adb shell input text` stops after about 100 characters; `uiautomator dump` can return the previous screen for a few seconds after a reload.

The emulator is left as found: app lock off (it was off at the start; PIN set only for check 9), light mode, animation scales back to 1.0 (and `animator_duration_scale` unset, as it was), `wm size` and `wm density` reset. Test data added on Today (Dec 4): stickers, two tapes, a photo, three doodles, four GIFs and four day notes.

## Controller rulings (from the ledger)

- **Task 3:** sticker drop shadow deferred to the Task 13 device check: the spec leaves the outline technique to the builder and a second emoji layer ghosts; Jest can't judge looks; cost if wrong: a small style tweak after the device look. *(Settled in `7644133`.)*
- **Task 8:** `clampItem`'s `MIN_ITEM_W` would enlarge dots and small doodles about 6×, conflicting with plan D3 ("clampItem grows a too-small box"); spec §4.5 only requires box = stroke bounds + half pen, points relative to the box, and a tap must stay a dot. Decision: `toDoodle` widens the box to at least `MIN_ITEM_W` about its centre (points remapped, the drawing keeps its drawn scale), so `clampItem` never scales a new doodle. Cost if wrong: small doodles get a larger invisible hit box.
- **Task 11:** option (i) for corners on `journal.day` / feelings (types with no title field): when a type has no title item, the corner anchors to the first note slip placed, at that point in the draw order; Task 12 renders `style.corner` on title or note field items. Cost if wrong: a corner on a note slip instead of none; easy to revert.

## Decisions taken in Task 13 (check these)

| # | Decision | Why | If wrong |
|---|---|---|---|
| T13-1 | Back in draw mode keeps a drawing: with strokes it does nothing; with none it leaves draw mode. | An edge stroke became Back and closed the app. Cancel and Done are on screen; Back as Cancel would still lose a drawing to an accidental edge stroke. | Someone who presses Back on purpose with strokes on the page sees nothing happen; make Back cancel (one line in `draw-layer.tsx`), or add native gesture-exclusion rects later. |
| T13-2 | The sticker's shadow is soft all round the cut-out, not offset downwards. | Android cuts an offset emoji shadow off in a straight line. | A "lifted" look would need an offset shadow drawn another way (an SVG or a View, not a text shadow). |
| T13-3 | Corner stickers sit centred on the box's corner, half outside. | Inside the box they covered text. | A corner can now reach 0.03 page units past its slip or title. |

## Deferred (minors from the task reviews that remain)

Fixed or settled in Task 13, so not listed: the sticker doc comment's drop shadow (T3), the toolbar wrap (T9), hardware Back while drawing (T9), the doodle offset at a clamped scroll (T9), the corner over text (T12), the tape's torn-end asymmetry (T5, judged fine), `CHAR_WIDTH.hand` from one sample (T10, now four).

- **T3:** the sticker ring width and halo size are still inline expressions of the page width (the layer count and shadow opacity are named constants now); no test for a whitespace-trimmed emoji or label.
- **T4:** the tray's earned key is `${i}:${id}`, not pluginId + id (`tier-ring-${id}` testIDs may collide across plugins); a synchronous throw from `stickerSources()` / `list()` escapes the `.catch`; defs kept across a lock; literals `borderWidth: 2` and a font weight; no stale-response or unmount tests.
- **T5:** the TapeView test doesn't check the fill token; no "lock closes the tape picker" test.
- **T6:** no tests for `remove()` clearing the GIF cache or the GIF generation guard.
- **T7:** silent `.catch` on the cleanup `remove` (photo and GIF); `select()` inside the inner `try`; `onScrollEndDrag` reads the throttled `scrollY` ref (could use the event's `contentOffset`); no editor test that a scroll updates `visible`.
- **T8:** the cap test asserts `<=` not `===`; `toDoodle` has no guard for non-finite coordinates or a width ≤ 0; the `canvas` token type is one long line.
- **T9:** a second finger leaves a dot (drop a cancelled stroke with ≤ 1 point); the duplicated `draw` test helper. New from the device: an edge swipe leaves a short stub stroke before Back takes over (Undo removes it).
- **T10:** 0.42 is pinned by a mirror in the templates test; switching a note's face in `editText` doesn't re-estimate `h` (the measured-height loop corrects it).
- **T11:** one rng stream re-rolls later items when content changes; `unit` length counts UTF-16 units and allows whitespace only; core `validate.test` imports plugins; the second toggle test lacks `toBeDefined`; the idempotence test covers the titled path only.
- **T12:** photo-tape literals inline; the unit line's JSX is duplicated in two card variants; no test for Cards without a unit or a unit via the canvas-page lookup; an edge case in rolling back overlapping toggles.

## Final review fix wave

Fixes from the whole-branch review, after `aef17a9`. 1150 tests pass, `tsc` and `npx expo lint` clean.

| Commit | Fixes |
|---|---|
| `decf6af` | Draw mode's Back listener is added through `useFocusEffect`, so a Journal tab left in the background no longer swallows Back on Habits and the screens pushed from it (T13-1 behaviour kept while focused). |
| `2ba8fd9` | Tape swatches are 48 dp tall (and 48+ wide); `TapeView`'s root takes touches again, so a strip can be selected and dragged (`ItemNode`'s detectors sit on that root); the sticker tray's Pack and Achievements tabs report `selected`; an unknown tape colour name draws as kraft; one `stickerLabel` helper builds the TalkBack label for the canvas and the tray; one `TAPE_HEIGHT` (in `canvas/types.ts`) for the day tape and the photo tape. |
| `af24942` | An unexpected GIF failure says "That GIF couldn't be opened just now." (`GIF_FAILED_COPY`); `CanvasEditor` reports `onDrawingChange` from the handlers that start and end draw mode, and the day screen disables and dims Previous/Next day, Today and the Cards/Canvas toggle meanwhile (it also resets on a day change or lock). |
| `2bdf2de` | `parseDoodle` rejects a body with more than `MAX_DOODLE_POINTS` points in all; `importGif` asks the new optional `ImagePrep.size` (`File.size` in `expo-media.ts`) first and refuses an over-cap file before reading it (the source is still discarded); `variation()` / `setVariation()` run through the service's `serial` chain and `readVariation()` replaces the four inline reads. |

The `addPhoto` / `addGif` helper fold was left out: the two flows differ in picker, importer, adder and error mapping, so a shared helper would take four callbacks for little gain.

## Real-phone-only checks

- **Tape after the fix wave:** that a tape strip that isn't selected can be tapped (it selects) and dragged. Not driven on the emulator in the fix wave (it needs a fresh dev build); Jest covers that the root takes touches and that tape selects.

- **K1 (from 7a), again:** explore-by-touch on canvas items with TalkBack, the one-frame jump on release, and the page's drift at the start of a pinch. Add the new kinds (sticker, tape, doodle, GIF) to the explore-by-touch pass.
- **GIF memory and smoothness on a mid-range phone:** a page with 4 real-world GIFs (a few MB each, larger than the test files) should scroll smoothly and not run the phone hot; watch `dumpsys meminfo` and `gfxinfo`. If it stutters, animate only the selected or most visible GIF (spec §6). The emulator hinted at a cost (half the frames with 4 GIFs), but it renders in software.
- **Drawing latency in a release build:** strokes redraw at most once a frame through React state; check on a phone, in a release build (no dev-mode overhead), that a fast stroke keeps up with the finger.
- **Gesture navigation in draw mode:** that an edge stroke now leaves the drawing in place, and how often real strokes near the edge hit Back.

## Plan 8 prerequisites

Plan 8 is backup, updates and release (roadmap: encrypted password-protected export/restore, a GitHub releases update check, a signed APK pipeline, "delete this plugin's data").

- **Export/restore must carry the canvas and its media:** `journal_frames` and `journal_canvas_items` (all kinds, including `sticker`, `tape`, `doodle`, `gif`; doodle `body` JSON `v: 1`; `style` JSON with `tape`, `corner`, `hand`, `label`, `tier`, `role`, `mat`), and every committed media pair, GIFs included (`mime` `image/gif`, raw bytes up to 8 MB each, so an export can be large). Skip pending (uncommitted) media. Journal settings to keep: `view`, `variation`, `sticker.recent`.
- **Achievement stickers are self-contained** (emoji, label and tier on the row). A restore doesn't depend on Gamification's tables, and "delete Gamification's data" leaves placed stickers on the pages; decide whether that is wanted.
- **"Delete Journal's data"** must remove canvas rows and their media (`photo` / `photo_day` / `gif`) after the delete commits, then sweep the media store.
- **Release build:** run `npx expo prebuild --clean` in the pipeline so the `expo-font` config plugin embeds Patrick Hand; ship `THIRD_PARTY_NOTICES.md` (SIL OFL 1.1) with the release and link it from the app's About if there is one.
- **The update check is the app's first network call.** 7b added none (the font is bundled at build time); keep GIFs local-only.
- **Real-phone checks above** (K1, GIF memory, drawing latency) belong before the first public release.
