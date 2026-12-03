import { router } from "expo-router";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View, type AccessibilityActionEvent } from "react-native";
import {
  GestureDetector,
  ScrollView,
  usePanGesture,
  usePinchGesture,
  useRotationGesture,
  useSimultaneousGestures,
  useTapGesture,
  type PanGesture,
  type TapGesture,
} from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { useHost } from "@/core/app-provider";
import type { DayKey } from "@/core/days/days";
import { InlineConfirm } from "@/core/ui/inline-confirm";
import { PillButton } from "@/core/ui/pill-button";
import { useChanged } from "@/core/ui/use-changed";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";
import type { JournalEntry } from "../../journal-service";
import { carriedBy, type CanvasService } from "../canvas-service";
import { applyPinch } from "../geometry";
import type { CanvasDay, CanvasFrame, CanvasItem, Transform } from "../types";
import { useCanvas, useCanvasDay } from "../use-canvas";
import { CanvasPage } from "./canvas-page";

export const EMPTY_CANVAS_COPY = "A blank page. Add an entry, a note or a photo.";

type Selection = { kind: "item"; id: string } | { kind: "frame"; entryId: string } | null;

/** D10: a nudge in page units, a resize factor and a turn in degrees. */
const NUDGE = 0.02;
const GROW = 1.1;
const TURN = 15;
/** Note labels read this many characters of the text. */
const LABEL_CHARS = 60;
/** The frame resize knob's touch area, in points. */
const KNOB = 32;

/** Live gesture offsets, in pixels and radians, shown until the reloaded day arrives. */
interface Live {
  dx: SharedValue<number>;
  dy: SharedValue<number>;
  scale: SharedValue<number>;
  rot: SharedValue<number>;
  rw: SharedValue<number>;
  rh: SharedValue<number>;
}

type ItemMode = "still" | "selected" | "carried";

function resetLive(live: Live) {
  live.dx.set(0);
  live.dy.set(0);
  live.scale.set(1);
  live.rot.set(0);
  live.rw.set(0);
  live.rh.set(0);
}

const transformOf = (i: CanvasItem): Transform => ({ x: i.x, y: i.y, w: i.w, h: i.h, rotation: i.rotation, font: i.font });

/** What TalkBack reads for an item, or null when the item shows nothing (an emptied field). */
function itemLabel(item: CanvasItem, entry: JournalEntry | undefined, typeName: (typeId: string) => string | undefined, fieldLabel: (typeId: string, key: string) => string | undefined): string | null {
  switch (item.kind) {
    case "text":
      return `Note: ${(item.body ?? "").slice(0, LABEL_CHARS)}`;
    case "photo_day":
      return "Photo";
    case "photo": {
      const name = entry ? typeName(entry.typeId) : undefined;
      return name ? `Photo, ${name}` : "Photo";
    }
    case "links":
      if (!entry || entry.links.length === 0) return null;
      return `Links: ${entry.links.map((l) => l.label).join(", ")}`;
    case "field": {
      const v = entry && item.source ? entry.fields[item.source] : undefined;
      if (v === undefined || v === null || v === "") return null;
      const label = (entry && item.source && fieldLabel(entry.typeId, item.source)) ?? item.source ?? "";
      return `${label}: ${v}`;
    }
  }
}

function itemActions(item: CanvasItem) {
  return [
    { name: "activate", label: "Select" },
    { name: "moveUp", label: "Move up" },
    { name: "moveDown", label: "Move down" },
    { name: "moveLeft", label: "Move left" },
    { name: "moveRight", label: "Move right" },
    { name: "bigger", label: "Bigger" },
    { name: "smaller", label: "Smaller" },
    { name: "rotate", label: "Rotate" },
    { name: "toFront", label: "To front" },
    { name: "toBack", label: "To back" },
    item.entryId === null ? { name: "delete", label: "Delete" } : { name: "hide", label: "Hide" },
  ];
}

/**
 * The day's canvas, editable: tap to select an item or a frame, drag the selection with one finger,
 * pinch and twist a selected item with two, resize a selected frame from its corner knob. The selection
 * bar under the page holds the rest. Every change is written once, when the gesture ends; the live
 * offset stays on screen until the reloaded day arrives.
 */
export function CanvasEditor({ day }: { day: DayKey }) {
  const { colors, space, font } = useTheme();
  const host = useHost();
  const canvas = useCanvas();
  const loaded = useCanvasDay(day);
  const { locked } = useAppLock();
  const { width } = useWindowDimensions();
  const [picked, setPicked] = useState<Selection>(null);
  const [confirming, setConfirming] = useState(false);

  if (useChanged(locked) && locked) {
    setPicked(null);
    setConfirming(false);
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

  const empty = loaded.frames.length === 0 && loaded.items.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas.paper }}>
      <ScrollView style={{ flex: 1 }} requireToFail={[pan, resize]}>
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
                      pan={frame?.entryId === f.entryId ? pan : undefined}
                      resize={frame?.entryId === f.entryId ? resize : undefined}
                      paperTap={paperTap}
                      onSelect={() => select({ kind: "frame", entryId: f.entryId })}
                    />
                  )}
                />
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
      {item || frame ? (
        <SelectionBar
          day={loaded}
          item={item}
          frame={frame}
          confirming={confirming}
          canvas={canvas}
          run={run}
          onConfirm={setConfirming}
          onDone={() => select(null)}
        />
      ) : null}
    </View>
  );
}

function ItemNode({
  item,
  node,
  pagePx,
  label,
  mode,
  live,
  pan,
  paperTap,
  onSelect,
  onAction,
}: {
  item: CanvasItem;
  node: ReactNode;
  pagePx: number;
  label: string | null;
  mode: ItemMode;
  live: Live;
  pan: PanGesture | undefined;
  paperTap: TapGesture;
  onSelect: () => void;
  onAction: (name: string) => void;
}) {
  const { colors, radius } = useTheme();
  // A tap on an item wins over the paper beneath it.
  const tap = useTapGesture({
    runOnJS: true,
    testID: `canvas-tap-${item.id}`,
    block: paperTap,
    onActivate: () => onSelect(),
  });
  const moves = mode === "still" ? 0 : 1;
  const own = mode === "selected" ? 1 : 0;
  const animated = useAnimatedStyle(() => ({
    transform: [
      { translateX: live.dx.get() * moves },
      { translateY: live.dy.get() * moves },
      { rotate: `${live.rot.get() * own}rad` },
      { scale: own ? live.scale.get() : 1 },
    ],
  }));
  const box = {
    left: item.x * pagePx,
    top: item.y * pagePx,
    width: item.w * pagePx,
    height: item.h * pagePx,
  };
  const touchable = <GestureDetector gesture={tap}>{node}</GestureDetector>;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        StyleSheet.absoluteFill,
        // Pinch and twist turn the item about its own centre.
        { transformOrigin: [box.left + box.width / 2, box.top + box.height / 2, 0] },
        animated,
      ]}
    >
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
        {pan ? <GestureDetector gesture={pan}>{touchable}</GestureDetector> : touchable}
      </View>
      {label !== null ? (
        // What TalkBack focuses: the item's box, read by its label, with D10's actions. Touches pass through.
        <View
          accessible
          accessibilityLabel={label}
          accessibilityState={{ selected: mode === "selected" }}
          accessibilityActions={itemActions(item)}
          onAccessibilityAction={(e: AccessibilityActionEvent) => onAction(e.nativeEvent.actionName)}
          pointerEvents="none"
          style={{
            position: "absolute",
            ...box,
            transform: [{ rotate: `${item.rotation}deg` }],
            borderRadius: radius.sm,
            borderWidth: mode === "selected" ? 2 : 0,
            borderColor: colors.accent,
          }}
        />
      ) : null}
    </Animated.View>
  );
}

function FrameNode({
  frame,
  node,
  pagePx,
  name,
  selected,
  live,
  pan,
  resize,
  paperTap,
  onSelect,
}: {
  frame: CanvasFrame;
  node: ReactNode;
  pagePx: number;
  name: string | undefined;
  selected: boolean;
  live: Live;
  pan: PanGesture | undefined;
  resize: PanGesture | undefined;
  paperTap: TapGesture;
  onSelect: () => void;
}) {
  const { font } = useTheme();
  // Empty space inside the frame and its label (just above it) select the frame; items sit above both.
  const tap = useTapGesture({
    runOnJS: true,
    testID: `canvas-tap-frame-${frame.entryId}`,
    block: paperTap,
    onActivate: () => onSelect(),
  });
  const moves = selected ? 1 : 0;
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: live.dx.get() * moves }, { translateY: live.dy.get() * moves }],
  }));
  const hit = (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={name ? `Frame, ${name}` : "Frame"}
      accessibilityState={{ selected }}
      accessibilityActions={[{ name: "activate" }]}
      onAccessibilityAction={(e: AccessibilityActionEvent) => {
        if (e.nativeEvent.actionName === "activate") onSelect();
      }}
      style={{
        position: "absolute",
        left: frame.x * pagePx,
        top: frame.y * pagePx - font.small,
        width: frame.w * pagePx,
        height: frame.h * pagePx + font.small,
      }}
    />
  );
  const touchable = <GestureDetector gesture={tap}>{hit}</GestureDetector>;

  return (
    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, animated]}>
      {node}
      {pan ? <GestureDetector gesture={pan}>{touchable}</GestureDetector> : touchable}
      {resize ? <ResizeKnob frame={frame} pagePx={pagePx} live={live} resize={resize} /> : null}
    </Animated.View>
  );
}

/** The selected frame's outline, following the knob at its bottom-right corner while it is dragged. */
function ResizeKnob({ frame, pagePx, live, resize }: { frame: CanvasFrame; pagePx: number; live: Live; resize: PanGesture }) {
  const { colors, radius } = useTheme();
  const w = frame.w * pagePx;
  const h = frame.h * pagePx;
  const outline = useAnimatedStyle(() => ({
    width: Math.max(0, w + live.rw.get()),
    height: Math.max(0, h + live.rh.get()),
  }));
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: live.rw.get() }, { translateY: live.rh.get() }],
  }));
  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            left: frame.x * pagePx,
            top: frame.y * pagePx,
            borderWidth: 2,
            borderColor: colors.accent,
            borderRadius: radius.md,
          },
          outline,
        ]}
      />
      <GestureDetector gesture={resize}>
        <Animated.View
          accessibilityLabel="Resize the frame"
          style={[
            {
              position: "absolute",
              left: frame.x * pagePx + w - KNOB / 2,
              top: frame.y * pagePx + h - KNOB / 2,
              width: KNOB,
              height: KNOB,
              alignItems: "center",
              justifyContent: "center",
            },
            knob,
          ]}
        >
          <View
            style={{
              width: KNOB / 2,
              height: KNOB / 2,
              borderRadius: radius.pill,
              backgroundColor: colors.accent,
              borderWidth: 2,
              borderColor: colors.surface,
            }}
          />
        </Animated.View>
      </GestureDetector>
    </>
  );
}

function SelectionBar({
  day,
  item,
  frame,
  confirming,
  canvas,
  run,
  onConfirm,
  onDone,
}: {
  day: CanvasDay;
  item: CanvasItem | undefined;
  frame: CanvasFrame | undefined;
  confirming: boolean;
  canvas: CanvasService;
  run: (work: Promise<void>) => void;
  onConfirm: (asking: boolean) => void;
  onDone: () => void;
}) {
  const { colors, space } = useTheme();
  const bar = (children: ReactNode) => (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: space.sm,
        padding: space.md,
        borderTopWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      {children}
    </View>
  );

  if (item && confirming) {
    return (
      <View style={{ padding: space.md, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
        <InlineConfirm
          message="Delete this from the page?"
          confirmLabel="Delete"
          cancelLabel="Keep it"
          onCancel={() => onConfirm(false)}
          onConfirm={() => {
            onConfirm(false);
            run(canvas.removeDayItem(item.id));
          }}
        />
      </View>
    );
  }

  if (item) {
    const entryId = item.entryId;
    return bar(
      <>
        <PillButton variant="outline" label="To front" onPress={() => run(canvas.toFront(item.id))} />
        <PillButton variant="outline" label="To back" onPress={() => run(canvas.toBack(item.id))} />
        {entryId === null ? (
          <PillButton variant="outline" label="Delete" onPress={() => onConfirm(true)} />
        ) : (
          <>
            <PillButton variant="outline" label="Hide" onPress={() => run(canvas.hide(item.id))} />
            <PillButton
              variant="outline"
              label="Edit"
              onPress={() => router.push({ pathname: "/journal/edit", params: { id: entryId } })}
            />
          </>
        )}
        <PillButton label="Done" onPress={onDone} />
      </>,
    );
  }

  if (!frame) return null;
  const hidden = day.items.filter((i) => i.entryId === frame.entryId && i.hidden).length;
  return bar(
    <>
      <PillButton
        variant="outline"
        label="Edit entry"
        onPress={() => router.push({ pathname: "/journal/edit", params: { id: frame.entryId } })}
      />
      {hidden > 0 ? (
        <PillButton variant="outline" label={`Show hidden (${hidden})`} onPress={() => run(canvas.showHidden(frame.entryId))} />
      ) : null}
      <PillButton label="Done" onPress={onDone} />
    </>,
  );
}
