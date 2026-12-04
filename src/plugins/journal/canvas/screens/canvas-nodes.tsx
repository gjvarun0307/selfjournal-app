import { type ReactNode } from "react";
import { StyleSheet, View, type AccessibilityActionEvent } from "react-native";
import { GestureDetector, useTapGesture, type PanGesture, type TapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { useTheme } from "@/theme/use-theme";
import type { JournalEntry } from "../../journal-service";
import type { CanvasFrame, CanvasItem } from "../types";

/** Note labels read this many characters of the text. */
const LABEL_CHARS = 60;
/** The frame resize knob's touch area, in points. */
const KNOB = 32;
/** How far, in points, a finger may slide and still tap; a tap has no limit by default, so a swipe would select. */
export const TAP_MAX_DISTANCE = 10;

/** Live gesture offsets, in pixels and radians, shown until the reloaded day arrives. */
export interface Live {
  dx: SharedValue<number>;
  dy: SharedValue<number>;
  scale: SharedValue<number>;
  rot: SharedValue<number>;
  rw: SharedValue<number>;
  rh: SharedValue<number>;
}

export type ItemMode = "still" | "selected" | "carried";

export function resetLive(live: Live) {
  live.dx.set(0);
  live.dy.set(0);
  live.scale.set(1);
  live.rot.set(0);
  live.rw.set(0);
  live.rh.set(0);
}

/** What TalkBack reads for an item, or null when the item shows nothing (an emptied field). */
export function itemLabel(item: CanvasItem, entry: JournalEntry | undefined, typeName: (typeId: string) => string | undefined, fieldLabel: (typeId: string, key: string) => string | undefined): string | null {
  switch (item.kind) {
    case "text":
      return `Note: ${(item.body ?? "").slice(0, LABEL_CHARS)}`;
    case "photo_day":
      return "Photo";
    case "photo": {
      const name = entry ? typeName(entry.typeId) : undefined;
      return name ? `Photo, ${name}` : "Photo";
    }
    case "sticker": {
      const label = item.style.label ?? "";
      return item.style.tier ? `Sticker, ${label} (${item.style.tier})` : `Sticker, ${label}`;
    }
    case "tape":
      return item.style.tape ? `Washi tape, ${item.style.tape}` : "Washi tape";
    case "doodle":
      return "Doodle";
    case "gif":
      return "GIF";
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

export function ItemNode({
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
    maxDistance: TAP_MAX_DISTANCE,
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
  // Keyed so selecting mounts a new detector for the drag: a detector handed another gesture never
  // receives touches again on the device.
  const touchable = <GestureDetector key="tap" gesture={tap}>{node}</GestureDetector>;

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
        {pan ? <GestureDetector key="pan" gesture={pan}>{touchable}</GestureDetector> : touchable}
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

export function FrameNode({
  frame,
  node,
  pagePx,
  name,
  selected,
  live,
  paperTap,
  onSelect,
}: {
  frame: CanvasFrame;
  node: ReactNode;
  pagePx: number;
  name: string | undefined;
  selected: boolean;
  live: Live;
  paperTap: TapGesture;
  onSelect: () => void;
}) {
  const { font } = useTheme();
  // Empty space inside the frame and its label (just above it) select the frame; items sit above both.
  // Once selected, the frame's FrameSurface (drawn above the items) takes its drags.
  const tap = useTapGesture({
    runOnJS: true,
    testID: `canvas-tap-frame-${frame.entryId}`,
    maxDistance: TAP_MAX_DISTANCE,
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

  return (
    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, animated]}>
      {node}
      <GestureDetector gesture={tap}>{hit}</GestureDetector>
    </Animated.View>
  );
}

/**
 * The selected frame's drag surface and resize knob, drawn above every item so a drag that starts on
 * an item inside the frame moves the frame (Gesture Handler stops at the first view that is hit). A tap
 * on it reports the page point, so the item under the finger can still be picked.
 */
export function FrameSurface({
  frame,
  pagePx,
  live,
  pan,
  resize,
  paperTap,
  onTapAt,
}: {
  frame: CanvasFrame;
  pagePx: number;
  live: Live;
  pan: PanGesture;
  resize: PanGesture;
  paperTap: TapGesture;
  onTapAt: (p: { x: number; y: number }) => void;
}) {
  const { font } = useTheme();
  const left = frame.x * pagePx;
  // Like the frame's own hit area, the surface takes in the label strip above the frame.
  const top = frame.y * pagePx - font.small;
  const tap = useTapGesture({
    runOnJS: true,
    testID: "canvas-tap-frame-surface",
    maxDistance: TAP_MAX_DISTANCE,
    block: paperTap,
    onActivate: (e) => onTapAt({ x: (left + e.x) / pagePx, y: (top + e.y) / pagePx }),
  });
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: live.dx.get() }, { translateY: live.dy.get() }],
  }));
  return (
    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, animated]}>
      <GestureDetector gesture={pan}>
        <GestureDetector gesture={tap}>
          {/* TalkBack reaches the frame and its items through their own views; this is for fingers only. */}
          <View
            testID="canvas-frame-surface"
            importantForAccessibility="no"
            style={{ position: "absolute", left, top, width: frame.w * pagePx, height: frame.h * pagePx + font.small }}
          />
        </GestureDetector>
      </GestureDetector>
      <ResizeKnob frame={frame} pagePx={pagePx} live={live} resize={resize} />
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
          testID="canvas-frame-knob"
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
