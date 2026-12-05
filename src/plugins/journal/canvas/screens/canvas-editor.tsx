import { router } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import {
  GestureDetector,
  ScrollView,
  usePanGesture,
  usePinchGesture,
  useRotationGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { useHost, useMedia } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { MediaNotGifError, MediaTooLargeError } from "@/core/media/types";
import { sheetBehindProps } from "@/core/ui/sheet";
import { useChanged } from "@/core/ui/use-changed";
import { useAppLock } from "@/screens/lock";
import type { TapeColor } from "@/theme/tokens";
import { useTheme } from "@/theme/use-theme";
import { pickGif, pickImages } from "../../pick-images";
import { carriedBy } from "../canvas-service";
import type { DrawnStroke } from "../doodle";
import { applyPinch, itemAt } from "../geometry";
import type { CanvasItem, StickerChoice, Transform } from "../types";
import { useCanvas, useCanvasDay } from "../use-canvas";
import { AddButton, AddSheet } from "./add-sheet";
import { CanvasPage } from "./canvas-page";
import { FrameNode, FrameSurface, itemLabel, ItemNode, resetLive, TAP_MAX_DISTANCE, type Live } from "./canvas-nodes";
import { DrawLayer } from "./draw-layer";
import { NoteSheet } from "./note-sheet";
import { SelectionBar } from "./selection-bar";
import { StickerTray } from "./sticker-tray";
import { TapePicker } from "./tape-picker";

const PHOTO_FAILED_COPY = "Photos couldn't be opened just now.";
export const GIF_FAILED_COPY = "That GIF couldn't be opened just now.";
export const GIF_NOT_GIF_COPY = "That file isn't a GIF. Use Photo for still pictures.";
export const GIF_TOO_BIG_COPY = "That GIF is too big for the page (8 MB at most).";
export const EMPTY_CANVAS_COPY = "A blank page. Add an entry, a note or a photo.";

type Selection = { kind: "item"; id: string } | { kind: "frame"; entryId: string } | null;
/** The note sheet's subject: a new note, or the day text note being edited. */
type NoteDraft = { id: string | null; body: string; hand: boolean } | null;

/** D10: a nudge in page units, a resize factor and a turn in degrees. */
const NUDGE = 0.02;
const GROW = 1.1;
const TURN = 15;

/** The two-finger gesture in progress: which of pinch and twist are on, and their final values. */
const newTwist = (round: number) => ({ round, pinch: false, rotate: false, scale: 1, radians: 0 });

const transformOf = (i: CanvasItem): Transform => ({ x: i.x, y: i.y, w: i.w, h: i.h, rotation: i.rotation, font: i.font });

/**
 * The day's canvas, editable: tap to select an item or a frame, drag the selection with one finger,
 * pinch and twist a selected item with two, resize a selected frame from its corner knob. The selection
 * bar under the page holds the rest. Every change is written once, when the gesture ends; the live
 * offset stays on screen until the reloaded day arrives. The + button adds an entry, a text note, a
 * photo, a sticker, tape, a doodle or a GIF; a new day item lands at the centre of the visible part of the
 * page (a doodle where it was drawn), selected. While drawing, the page holds still and the + button and
 * the selection bar step aside, and `onDrawingChange` tells the screen (so it can hold its controls).
 */
export function CanvasEditor({ day, onDrawingChange }: { day: DayKey; onDrawingChange?: (drawing: boolean) => void }) {
  const { colors, space, font } = useTheme();
  const host = useHost();
  const canvas = useCanvas();
  const loaded = useCanvasDay(day);
  const { locked } = useAppLock();
  const media = useMedia();
  const { width, height } = useWindowDimensions();
  const [picked, setPicked] = useState<Selection>(null);
  const [confirming, setConfirming] = useState(false);
  const [adding, setAdding] = useState(false);
  // A failed read keeps `true`: the service treats a missing setting as on.
  const [variation, setVariation] = useState(true);
  const variationTouched = useRef(false);
  const [note, setNote] = useState<NoteDraft>(null);
  const [stickers, setStickers] = useState(false);
  const [tapes, setTapes] = useState(false);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  // Draw mode, and where the visible page starts (page units) when it began; the page doesn't scroll in it.
  const [drawing, setDrawing] = useState<{ top: number } | null>(null);
  // Two fingers are pinching or twisting; `twistRound` counts locks and day changes (see `twist` below).
  const [twisting, setTwisting] = useState(false);
  const [twistRound, setTwistRound] = useState(0);

  // Nothing in an open sheet is saved when the app locks.
  if (useChanged(locked) && locked) {
    setPicked(null);
    setConfirming(false);
    setAdding(false);
    setNote(null);
    setStickers(false);
    setTapes(false);
    setPhotoNote(null);
    setDrawing(null);
    setTwisting(false);
    setTwistRound((r) => r + 1);
  }
  if (useChanged(day)) {
    setPicked(null);
    setConfirming(false);
    setPhotoNote(null);
    setDrawing(null);
    setTwisting(false);
    setTwistRound((r) => r + 1);
  }

  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const scale = useSharedValue(1);
  const rot = useSharedValue(0);
  const rw = useSharedValue(0);
  const rh = useSharedValue(0);
  const live: Live = { dx, dy, scale, rot, rw, rh };
  const reset = () => resetLive(live);

  // The visible part of the page, for placing new day items: the scroll offset and the viewport height, in px.
  const scrollY = useRef(0);
  const viewportPx = useRef(0);
  // The same window in page units, for GIFs; set on layout and when a scroll ends, never per frame.
  const [visible, setVisible] = useState<{ top: number; bottom: number } | undefined>(undefined);
  const updateVisible = () => {
    const top = scrollY.current / width;
    const bottom = top + (viewportPx.current || height) / width;
    setVisible((v) => (v && v.top === top && v.bottom === bottom ? v : { top, bottom }));
  };
  const centre = () => ({ x: 0.5, y: (scrollY.current + (viewportPx.current || height) / 2) / width });

  // Writes in flight. While one is, a reload (from anything else) keeps the live offset; the reload the
  // write itself causes arrives after it settles, and only then does the offset go, before the frame paints.
  const pending = useRef(0);
  useLayoutEffect(() => {
    if (pending.current === 0) resetLive({ dx, dy, scale, rot, rw, rh });
  }, [loaded, dx, dy, scale, rot, rw, rh]);
  useEffect(() => {
    let live = true;
    canvas
      .variation()
      .then((on) => live && !variationTouched.current && setVariation(on))
      .catch((e) => console.warn("[Journal] could not read the layout setting", e));
    return () => {
      live = false;
    };
  }, [canvas]);

  const run = (work: Promise<void>) => {
    pending.current++;
    work.then(
      () => {
        pending.current--;
      },
      (e) => {
        pending.current--;
        reset();
        console.warn("[Journal] could not change the canvas", e);
      },
    );
  };

  // The selection, if it still exists and shows.
  const item = picked?.kind === "item" ? loaded?.items.find((i) => i.id === picked.id && !i.hidden) : undefined;
  const frame = picked?.kind === "frame" ? loaded?.frames.find((f) => f.entryId === picked.entryId) : undefined;
  const selection: Selection = item ? picked : frame ? picked : null;

  const select = (s: Selection) => {
    setPicked(s);
    setConfirming(false);
  };

  const endPan = (tx: number, ty: number, canceled: boolean) => {
    if (canceled) return reset();
    if (item) run(canvas.setTransform(item.id, { ...transformOf(item), x: item.x + tx / width, y: item.y + ty / width }));
    else if (frame) run(canvas.moveFrame(frame.entryId, tx / width, ty / width));
    else reset();
  };
  const endTwist = (factor: number, radians: number) => {
    if (!item || (factor === 1 && radians === 0)) return reset();
    const turned = { ...transformOf(item), rotation: item.rotation + (radians * 180) / Math.PI };
    run(canvas.setTransform(item.id, applyPinch(turned, factor)));
  };
  const endResize = (tx: number, ty: number, canceled: boolean) => {
    if (canceled || !frame) return reset();
    run(canvas.resizeFrame(frame.entryId, frame.w + tx / width, frame.h + ty / width));
  };

  const paperTap = useTapGesture({
    runOnJS: true,
    testID: "canvas-tap-paper",
    maxDistance: TAP_MAX_DISTANCE,
    onActivate: () => select(null),
  });
  const pan = usePanGesture({
    testID: "canvas-pan",
    enabled: selection !== null,
    maxPointers: 1,
    onUpdate: (e) => {
      "worklet";
      live.dx.set(e.translationX);
      live.dy.set(e.translationY);
    },
    onDeactivate: (e) => {
      "worklet";
      scheduleOnRN(endPan, e.translationX, e.translationY, e.canceled);
    },
  });
  const resize = usePanGesture({
    testID: "canvas-resize",
    enabled: selection?.kind === "frame",
    maxPointers: 1,
    onUpdate: (e) => {
      "worklet";
      live.rw.set(e.translationX);
      live.rh.set(e.translationY);
    },
    onDeactivate: (e) => {
      "worklet";
      scheduleOnRN(endResize, e.translationX, e.translationY, e.canceled);
    },
  });
  // Pinch and twist run together; the change is written once, when the last of the two ends. Each
  // gesture sets its own flag on the JS thread when it starts and clears it when it ends, never per frame;
  // a flag set twice or cleared twice stays right. While either is on the page holds still: the scroll runs
  // alongside them and would otherwise follow one finger. A lock or a day change starts a new round, so a
  // flag whose end never came (a gesture disabled mid-pinch) is dropped.
  const twist = useRef(newTwist(twistRound));
  const current = () => {
    if (twist.current.round !== twistRound) twist.current = newTwist(twistRound);
    return twist.current;
  };
  const startTwist = (part: "pinch" | "rotate") => {
    current()[part] = true;
    setTwisting(true);
  };
  const endTwistPart = (part: "pinch" | "rotate", value: number, canceled: boolean) => {
    const t = current();
    if (!t[part]) return;
    t[part] = false;
    if (part === "pinch") t.scale = canceled ? 1 : value;
    else t.radians = canceled ? 0 : value;
    if (t.pinch || t.rotate) return;
    twist.current = newTwist(twistRound);
    setTwisting(false);
    endTwist(t.scale, t.radians);
  };
  const pinch = usePinchGesture({
    testID: "canvas-pinch",
    enabled: selection?.kind === "item",
    onActivate: () => {
      "worklet";
      scheduleOnRN(startTwist, "pinch");
    },
    onUpdate: (e) => {
      "worklet";
      live.scale.set(e.scale);
    },
    onDeactivate: (e) => {
      "worklet";
      scheduleOnRN(endTwistPart, "pinch", e.scale, e.canceled);
    },
  });
  const rotate = useRotationGesture({
    testID: "canvas-rotate",
    enabled: selection?.kind === "item",
    onActivate: () => {
      "worklet";
      scheduleOnRN(startTwist, "rotate");
    },
    onUpdate: (e) => {
      "worklet";
      live.rot.set(e.rotation);
    },
    onDeactivate: (e) => {
      "worklet";
      scheduleOnRN(endTwistPart, "rotate", e.rotation, e.canceled);
    },
  });
  const twoFingers = useSimultaneousGestures(pinch, rotate);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.canvas.paper }} />;

  const carried = frame ? new Set(carriedBy(frame, loaded.items)) : new Set<string>();
  const typeName = (typeId: string) => host.entryType(typeId)?.name;
  const fieldLabel = (typeId: string, key: string) => host.entryType(typeId)?.fields.find((f) => f.key === key)?.label;
  /** What TalkBack calls an item; null for one that shows nothing (an emptied field, links with none left). */
  const labelOf = (i: CanvasItem) => itemLabel(i, i.entryId ? loaded.entries[i.entryId] : undefined, typeName, fieldLabel);

  const onAction = (target: CanvasItem, name: string) => {
    const t = transformOf(target);
    switch (name) {
      case "activate":
        return select({ kind: "item", id: target.id });
      case "moveUp":
        return run(canvas.setTransform(target.id, { ...t, y: t.y - NUDGE }));
      case "moveDown":
        return run(canvas.setTransform(target.id, { ...t, y: t.y + NUDGE }));
      case "moveLeft":
        return run(canvas.setTransform(target.id, { ...t, x: t.x - NUDGE }));
      case "moveRight":
        return run(canvas.setTransform(target.id, { ...t, x: t.x + NUDGE }));
      case "bigger":
        return run(canvas.setTransform(target.id, applyPinch(t, GROW)));
      case "smaller":
        return run(canvas.setTransform(target.id, applyPinch(t, 1 / GROW)));
      case "rotate":
        return run(canvas.setTransform(target.id, { ...t, rotation: t.rotation + TURN }));
      case "toFront":
        return run(canvas.toFront(target.id));
      case "toBack":
        return run(canvas.toBack(target.id));
      case "hide":
        return run(canvas.hide(target.id));
      case "delete":
        setPicked({ kind: "item", id: target.id });
        setConfirming(true);
        return;
    }
  };

  const addEntry = () => {
    setAdding(false);
    router.push({ pathname: "/journal/new", params: { day } });
  };
  const addPhoto = () => {
    setAdding(false);
    setPhotoNote(null);
    const at = centre();
    run(
      (async () => {
        try {
          const [uri] = await pickImages(1);
          if (!uri) return;
          const record = await media.importImage(uri);
          try {
            const added = await canvas.addPhoto(day, record.id, at);
            select({ kind: "item", id: added.id });
          } catch (e) {
            await media.remove([record.id]).catch(() => undefined);
            throw e;
          }
        } catch (e) {
          console.warn("[Journal] could not add a photo", e);
          setPhotoNote(PHOTO_FAILED_COPY);
        }
      })(),
    );
  };
  const addGif = () => {
    setAdding(false);
    setPhotoNote(null);
    const at = centre();
    run(
      (async () => {
        try {
          const uri = await pickGif();
          if (!uri) return;
          const record = await media.importGif(uri);
          try {
            const added = await canvas.addGif(day, record.id, at);
            select({ kind: "item", id: added.id });
          } catch (e) {
            await media.remove([record.id]).catch(() => undefined);
            throw e;
          }
        } catch (e) {
          console.warn("[Journal] could not add a GIF", e);
          setPhotoNote(e instanceof MediaNotGifError ? GIF_NOT_GIF_COPY : e instanceof MediaTooLargeError ? GIF_TOO_BIG_COPY : GIF_FAILED_COPY);
        }
      })(),
    );
  };
  const addSticker = (s: StickerChoice) => {
    setStickers(false);
    run(canvas.addSticker(day, s, centre()).then((added) => select({ kind: "item", id: added.id })));
  };
  const addTape = (c: TapeColor) => {
    setTapes(false);
    run(canvas.addTape(day, c, centre()).then((added) => select({ kind: "item", id: added.id })));
  };
  const startDrawing = () => {
    setAdding(false);
    setPhotoNote(null);
    select(null);
    setDrawing({ top: scrollY.current / width });
    onDrawingChange?.(true);
  };
  const endDrawing = () => {
    setDrawing(null);
    onDrawingChange?.(false);
  };
  const addDoodle = (strokes: DrawnStroke[]) => {
    endDrawing();
    if (strokes.length === 0) return;
    run(
      canvas.addDoodle(day, strokes).then((added) => {
        if (added) select({ kind: "item", id: added.id });
      }),
    );
  };
  const saveNote = (body: string, hand: boolean) => {
    setNote(null);
    if (note?.id) return run(canvas.editText(note.id, body, hand));
    run(canvas.addText(day, body, centre(), hand).then((added) => select({ kind: "item", id: added.id })));
  };

  const empty = loaded.frames.length === 0 && loaded.items.length === 0;
  // Views behind an open sheet, or under the draw layer, are hidden from TalkBack.
  const covered = adding || note !== null || stickers || tapes || drawing !== null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas.paper }}>
      <View style={{ flex: 1 }} {...sheetBehindProps(covered)}>
        <ScrollView
          testID="canvas-scroll"
          style={{ flex: 1 }}
          requireToFail={[pan, resize]}
          // A second finger that lands a moment after the first would otherwise lose the pinch to the scroll.
          simultaneousWith={[pinch, rotate]}
          scrollEnabled={drawing === null && !(twisting && selection?.kind === "item")}
          scrollEventThrottle={16}
          onScroll={(e) => {
            const y = e.nativeEvent.contentOffset.y;
            scrollY.current = y;
            // The page can't scroll in draw mode, but it can settle as it starts: at a bottom-clamped
            // scroll the selection bar going away lets the page grow and the offset clamps back.
            if (drawing && drawing.top !== y / width) setDrawing({ top: y / width });
          }}
          onLayout={(e) => {
            viewportPx.current = e.nativeEvent.layout.height;
            updateVisible();
          }}
          onScrollEndDrag={updateVisible}
          onMomentumScrollEnd={updateVisible}
        >
          <GestureDetector gesture={twoFingers}>
            <View collapsable={false}>
              <GestureDetector gesture={paperTap}>
                <View collapsable={false}>
                  <CanvasPage
                    day={loaded}
                    widthPx={width}
                    visible={visible}
                    onTextHeight={(id, h) => {
                      canvas.reportHeight(id, h).catch((e) => console.warn("[Journal] could not store a height", e));
                    }}
                    renderItem={(i, node) => (
                      <ItemNode
                        item={i}
                        node={node}
                        pagePx={width}
                        label={labelOf(i)}
                        mode={item?.id === i.id ? "selected" : carried.has(i.id) ? "carried" : "still"}
                        live={live}
                        pan={item?.id === i.id ? pan : undefined}
                        paperTap={paperTap}
                        onSelect={() => select({ kind: "item", id: i.id })}
                        onAction={(name) => onAction(i, name)}
                      />
                    )}
                    renderFrame={(f, node) => (
                      <FrameNode
                        frame={f}
                        node={node}
                        pagePx={width}
                        name={typeName(loaded.entries[f.entryId]?.typeId ?? "")}
                        selected={frame?.entryId === f.entryId}
                        live={live}
                        paperTap={paperTap}
                        onSelect={() => select({ kind: "frame", entryId: f.entryId })}
                      />
                    )}
                  />
                  {frame ? (
                    <FrameSurface
                      frame={frame}
                      pagePx={width}
                      live={live}
                      pan={pan}
                      resize={resize}
                      paperTap={paperTap}
                      onTapAt={(p) => {
                        const hit = itemAt(loaded.items.filter((i) => labelOf(i) !== null), p);
                        if (hit) select({ kind: "item", id: hit.id });
                      }}
                    />
                  ) : null}
                  {empty ? (
                    <Text
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        top: space.xxl,
                        left: space.lg,
                        right: space.lg,
                        textAlign: "center",
                        color: colors.textMuted,
                        fontSize: font.body,
                      }}
                    >
                      {EMPTY_CANVAS_COPY}
                    </Text>
                  ) : null}
                </View>
              </GestureDetector>
            </View>
          </GestureDetector>
        </ScrollView>
        {photoNote ? (
          <Text
            accessibilityLiveRegion="polite"
            style={{
              position: "absolute",
              left: space.lg,
              right: space.xxl + space.xl + space.lg * 2,
              bottom: space.lg,
              color: colors.textMuted,
              fontSize: font.small,
            }}
          >
            {photoNote}
          </Text>
        ) : null}
        {drawing ? null : <AddButton onPress={() => setAdding(true)} />}
      </View>
      {(item || frame) && !drawing ? (
        <View {...sheetBehindProps(covered)}>
          <SelectionBar
            day={loaded}
            item={item}
            frame={frame}
            confirming={confirming}
            canvas={canvas}
            run={run}
            onConfirm={setConfirming}
            onEditNote={(target) => setNote({ id: target.id, body: target.body ?? "", hand: target.style.hand === true })}
            onDone={() => select(null)}
          />
        </View>
      ) : null}
      {drawing ? <DrawLayer widthPx={width} topUnits={drawing.top} onDone={addDoodle} onCancel={endDrawing} /> : null}
      <AddSheet
        visible={adding}
        onClose={() => setAdding(false)}
        onEntry={addEntry}
        onNote={() => {
          setAdding(false);
          setNote({ id: null, body: "", hand: true });
        }}
        onPhoto={addPhoto}
        onGif={addGif}
        onSticker={() => {
          setAdding(false);
          setStickers(true);
        }}
        onTape={() => {
          setAdding(false);
          setTapes(true);
        }}
        onDoodle={startDrawing}
        variation={variation}
        onVariation={(on) => {
          variationTouched.current = true;
          setVariation(on);
          run(
            canvas.setVariation(on).catch((e) => {
              setVariation(!on);
              throw e;
            }),
          );
        }}
      />
      <StickerTray visible={stickers} day={day} onPick={addSticker} onClose={() => setStickers(false)} />
      <TapePicker visible={tapes} onPick={addTape} onClose={() => setTapes(false)} />
      <NoteSheet visible={note !== null} initial={note?.body} initialHand={note?.hand} onSave={saveNote} onClose={() => setNote(null)} />
    </View>
  );
}
