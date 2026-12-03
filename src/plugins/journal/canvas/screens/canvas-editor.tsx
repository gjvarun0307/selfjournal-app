import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useLayoutEffect, useRef, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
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
import { Sheet, sheetBehindProps } from "@/core/ui/sheet";
import { useChanged } from "@/core/ui/use-changed";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";
import { pickImages } from "../../pick-images";
import { carriedBy } from "../canvas-service";
import { applyPinch, itemAt } from "../geometry";
import type { CanvasItem, Transform } from "../types";
import { useCanvas, useCanvasDay } from "../use-canvas";
import { CanvasPage } from "./canvas-page";
import { FrameNode, FrameSurface, itemLabel, ItemNode, resetLive, type Live } from "./canvas-nodes";
import { NoteSheet } from "./note-sheet";
import { SelectionBar } from "./selection-bar";

export const EMPTY_CANVAS_COPY = "A blank page. Add an entry, a note or a photo.";

type Selection = { kind: "item"; id: string } | { kind: "frame"; entryId: string } | null;
/** The note sheet's subject: a new note, or the day text note being edited. */
type NoteDraft = { id: string | null; body: string } | null;

/** D10: a nudge in page units, a resize factor and a turn in degrees. */
const NUDGE = 0.02;
const GROW = 1.1;
const TURN = 15;

const transformOf = (i: CanvasItem): Transform => ({ x: i.x, y: i.y, w: i.w, h: i.h, rotation: i.rotation, font: i.font });

/**
 * The day's canvas, editable: tap to select an item or a frame, drag the selection with one finger,
 * pinch and twist a selected item with two, resize a selected frame from its corner knob. The selection
 * bar under the page holds the rest. Every change is written once, when the gesture ends; the live
 * offset stays on screen until the reloaded day arrives. The + button adds an entry, a text note or a
 * photo; a new note or photo lands at the centre of the visible part of the page, selected.
 */
export function CanvasEditor({ day }: { day: DayKey }) {
  const { colors, space, radius, font } = useTheme();
  const host = useHost();
  const canvas = useCanvas();
  const loaded = useCanvasDay(day);
  const { locked } = useAppLock();
  const media = useMedia();
  const { width, height } = useWindowDimensions();
  const [picked, setPicked] = useState<Selection>(null);
  const [confirming, setConfirming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<NoteDraft>(null);

  // Nothing in an open sheet is saved when the app locks.
  if (useChanged(locked) && locked) {
    setPicked(null);
    setConfirming(false);
    setAdding(false);
    setNote(null);
  }
  if (useChanged(day)) {
    setPicked(null);
    setConfirming(false);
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
  const centre = () => ({ x: 0.5, y: (scrollY.current + (viewportPx.current || height) / 2) / width });

  // Writes in flight. While one is, a reload (from anything else) keeps the live offset; the reload the
  // write itself causes arrives after it settles, and only then does the offset go, before the frame paints.
  const pending = useRef(0);
  useLayoutEffect(() => {
    if (pending.current === 0) resetLive({ dx, dy, scale, rot, rw, rh });
  }, [loaded, dx, dy, scale, rot, rw, rh]);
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
  // Pinch and twist run together; the change is written once, when the last of the two ends. The count
  // lives on the JS thread: each gesture reports its start and end there once, never per frame.
  const twist = useRef({ active: 0, scale: 1, radians: 0 });
  const startTwist = () => {
    twist.current.active++;
  };
  const endTwistPart = (part: "scale" | "radians", value: number, canceled: boolean) => {
    const t = twist.current;
    if (part === "scale") t.scale = canceled ? 1 : value;
    else t.radians = canceled ? 0 : value;
    t.active = Math.max(0, t.active - 1);
    if (t.active > 0) return;
    twist.current = { active: 0, scale: 1, radians: 0 };
    endTwist(t.scale, t.radians);
  };
  const pinch = usePinchGesture({
    testID: "canvas-pinch",
    enabled: selection?.kind === "item",
    onActivate: () => {
      "worklet";
      scheduleOnRN(startTwist);
    },
    onUpdate: (e) => {
      "worklet";
      live.scale.set(e.scale);
    },
    onDeactivate: (e) => {
      "worklet";
      scheduleOnRN(endTwistPart, "scale", e.scale, e.canceled);
    },
  });
  const rotate = useRotationGesture({
    testID: "canvas-rotate",
    enabled: selection?.kind === "item",
    onActivate: () => {
      "worklet";
      scheduleOnRN(startTwist);
    },
    onUpdate: (e) => {
      "worklet";
      live.rot.set(e.rotation);
    },
    onDeactivate: (e) => {
      "worklet";
      scheduleOnRN(endTwistPart, "radians", e.rotation, e.canceled);
    },
  });
  const twoFingers = useSimultaneousGestures(pinch, rotate);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.canvas.paper }} />;

  const carried = frame ? new Set(carriedBy(frame, loaded.items)) : new Set<string>();
  const typeName = (typeId: string) => host.entryType(typeId)?.name;
  const fieldLabel = (typeId: string, key: string) => host.entryType(typeId)?.fields.find((f) => f.key === key)?.label;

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
    const at = centre();
    run(
      (async () => {
        const [uri] = await pickImages(1);
        if (!uri) return;
        const record = await media.importImage(uri);
        const added = await canvas.addPhoto(day, record.id, at);
        select({ kind: "item", id: added.id });
      })(),
    );
  };
  const saveNote = (body: string) => {
    setNote(null);
    if (note?.id) return run(canvas.editText(note.id, body));
    run(canvas.addText(day, body, centre()).then((added) => select({ kind: "item", id: added.id })));
  };

  const empty = loaded.frames.length === 0 && loaded.items.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas.paper }}>
      <View style={{ flex: 1 }} {...sheetBehindProps(adding || note !== null)}>
        <ScrollView
          testID="canvas-scroll"
          style={{ flex: 1 }}
          requireToFail={[pan, resize]}
          scrollEventThrottle={16}
          onScroll={(e) => {
            scrollY.current = e.nativeEvent.contentOffset.y;
          }}
          onLayout={(e) => {
            viewportPx.current = e.nativeEvent.layout.height;
          }}
        >
          <GestureDetector gesture={twoFingers}>
            <View collapsable={false}>
              <GestureDetector gesture={paperTap}>
                <View collapsable={false}>
                  <CanvasPage
                    day={loaded}
                    widthPx={width}
                    onTextHeight={(id, h) => {
                      canvas.reportHeight(id, h).catch((e) => console.warn("[Journal] could not store a height", e));
                    }}
                    renderItem={(i, node) => (
                      <ItemNode
                        item={i}
                        node={node}
                        pagePx={width}
                        label={itemLabel(i, i.entryId ? loaded.entries[i.entryId] : undefined, typeName, fieldLabel)}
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
                        const hit = itemAt(loaded.items, p);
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add to the page"
          onPress={() => setAdding(true)}
          style={({ pressed }) => ({
            position: "absolute",
            right: space.lg,
            bottom: space.lg,
            width: space.xxl + space.xl,
            height: space.xxl + space.xl,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: radius.pill,
            backgroundColor: colors.accent,
            transform: [{ scale: pressed ? 0.95 : 1 }],
          })}
        >
          <Ionicons name="add" size={space.xl + space.xs} color={colors.accentText} />
        </Pressable>
      </View>
      {item || frame ? (
        <SelectionBar
          day={loaded}
          item={item}
          frame={frame}
          confirming={confirming}
          canvas={canvas}
          run={run}
          onConfirm={setConfirming}
          onEditNote={(target) => setNote({ id: target.id, body: target.body ?? "" })}
          onDone={() => select(null)}
        />
      ) : null}
      <Sheet visible={adding} onClose={() => setAdding(false)}>
        <AddRow icon="document-text-outline" label="Entry" onPress={addEntry} />
        <AddRow
          icon="create-outline"
          label="Text note"
          onPress={() => {
            setAdding(false);
            setNote({ id: null, body: "" });
          }}
        />
        <AddRow icon="image-outline" label="Photo" onPress={addPhoto} />
      </Sheet>
      <NoteSheet visible={note !== null} initial={note?.body} onSave={saveNote} onClose={() => setNote(null)} />
    </View>
  );
}

/** One choice in the + sheet. */
function AddRow({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const { colors, space, radius, font } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        minHeight: space.xxl + space.lg,
        paddingHorizontal: space.md,
        borderRadius: radius.md,
        backgroundColor: pressed ? colors.border : undefined,
      })}
    >
      <Ionicons name={icon} size={font.title} color={colors.textMuted} />
      <Text style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
