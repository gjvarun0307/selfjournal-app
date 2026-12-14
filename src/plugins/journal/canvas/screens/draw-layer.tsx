import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Svg, { Path } from "react-native-svg";

import { PillButton } from "@/core/ui/pill-button";
import { PEN_COLORS, penColor, type PenColor } from "@/theme/tokens";
import { useTheme } from "@/theme/use-theme";
import { MAX_DOODLE_POINTS, PEN_SIZES, strokePath, type DrawnStroke } from "../doodle";

const PEN_NAMES: Record<PenColor, string> = { ink: "Ink", blue: "Blue", green: "Green", plum: "Plum", amber: "Amber" };
const SIZE_NAMES = ["Thin", "Medium", "Thick"];

/**
 * Draw mode: an absolute layer over the visible page, `topUnits` page units down. One finger draws in
 * page coordinates (`x / widthPx`, `topUnits + y / widthPx`); the toolbar under it picks the ink and the
 * pen size, undoes the last stroke, and cancels or hands the strokes over. The stroke in progress lives in
 * a ref and is redrawn at most once a frame, so drawing never waits on a render per move. Points stop at
 * MAX_DOODLE_POINTS for the whole doodle. Back keeps a drawing (see `onBack`). It can't be used with
 * TalkBack (the + sheet's row says so).
 */
export function DrawLayer({
  widthPx,
  topUnits,
  onDone,
  onCancel,
}: {
  widthPx: number;
  topUnits: number;
  onDone: (strokes: DrawnStroke[]) => void;
  onCancel: () => void;
}) {
  const { colors, space } = useTheme();
  const [pen, setPen] = useState<PenColor>("ink");
  const [size, setSize] = useState(1);
  const [strokes, setStrokes] = useState<DrawnStroke[]>([]);
  // A copy of the stroke in progress, taken once a frame; the ref is the stroke itself.
  const [live, setLive] = useState<DrawnStroke | null>(null);
  const drawing = useRef<DrawnStroke | null>(null);
  const frame = useRef<number | null>(null);
  const used = strokes.reduce((n, s) => n + s.pts.length / 2, 0);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  // Gesture navigation turns a stroke that starts at the screen's edge into Back: it never discards a
  // drawing (Cancel does). With nothing drawn yet, Back leaves draw mode.
  // Only while this screen is focused: tab screens stay mounted in the background.
  const drawn = strokes.length > 0;
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!drawn && drawing.current === null) onCancel();
        return true;
      });
      return () => sub.remove();
    }, [drawn, onCancel]),
  );

  const redraw = () => {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const s = drawing.current;
      setLive(s ? { ...s, pts: s.pts.slice() } : null);
    });
  };
  const addPoint = (x: number, y: number) => {
    const s = drawing.current;
    if (!s || used + s.pts.length / 2 >= MAX_DOODLE_POINTS) return;
    const px = x / widthPx;
    const py = topUnits + y / widthPx;
    const n = s.pts.length;
    if (n > 0 && s.pts[n - 2] === px && s.pts[n - 1] === py) return;
    s.pts.push(px, py);
    redraw();
  };
  const begin = (x: number, y: number) => {
    drawing.current = used < MAX_DOODLE_POINTS ? { pen, width: PEN_SIZES[size], pts: [] } : null;
    addPoint(x, y);
  };
  const finish = (x: number, y: number) => {
    addPoint(x, y);
    const s = drawing.current;
    drawing.current = null;
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    setLive(null);
    if (s && s.pts.length > 0) setStrokes((prev) => [...prev, s]);
  };

  const pan = usePanGesture({
    testID: "draw-pan",
    runOnJS: true,
    minDistance: 0,
    maxPointers: 1,
    onBegin: (e) => begin(e.x, e.y),
    onActivate: (e) => addPoint(e.x, e.y),
    onUpdate: (e) => addPoint(e.x, e.y),
    onFinalize: (e) => finish(e.x, e.y),
  });

  /** A stroke on this layer: page units shifted up by `topUnits`, then to pixels. */
  const path = (s: DrawnStroke, key: string) => (
    <Path
      key={key}
      d={strokePath(
        s.pts.map((p, i) => (i % 2 === 0 ? p : p - topUnits)),
        widthPx,
        widthPx,
      )}
      stroke={penColor(colors, s.pen)}
      strokeWidth={s.width * widthPx}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );

  return (
    <View style={StyleSheet.absoluteFill}>
      <GestureDetector key="draw" gesture={pan}>
        <View testID="draw-surface" collapsable={false} importantForAccessibility="no-hide-descendants" style={{ flex: 1 }}>
          <Svg width="100%" height="100%">
            {strokes.map((s, i) => path(s, `s${i}`))}
            {live ? path(live, "live") : null}
          </Svg>
        </View>
      </GestureDetector>
      <View
        style={{
          gap: space.sm,
          paddingHorizontal: space.sm,
          paddingVertical: space.md,
          borderTopWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        }}
      >
        {/* Inks and sizes are two unbroken groups: on a narrow phone the sizes move to a line of their own. */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: space.sm }}>
          <View style={{ flexDirection: "row" }}>
            {PEN_COLORS.map((name) => (
              <Choice key={name} label={PEN_NAMES[name]} selected={pen === name} onPress={() => setPen(name)}>
                <Dot diameter={space.xl} color={penColor(colors, name)} />
              </Choice>
            ))}
          </View>
          <View style={{ flexDirection: "row" }}>
            {PEN_SIZES.map((w, i) => (
              <Choice key={SIZE_NAMES[i]} label={SIZE_NAMES[i]} selected={size === i} onPress={() => setSize(i)}>
                <Dot diameter={Math.max(space.xs, w * widthPx)} color={penColor(colors, pen)} />
              </Choice>
            ))}
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <PillButton
              variant="outline"
              icon="arrow-undo-outline"
              label="Undo"
              disabled={strokes.length === 0}
              onPress={() => setStrokes((prev) => prev.slice(0, -1))}
            />
          </View>
          <View style={{ flex: 1 }}>
            <PillButton variant="quiet" label="Cancel" onPress={onCancel} />
          </View>
          <View style={{ flex: 1 }}>
            <PillButton label="Done" onPress={() => onDone(strokes)} />
          </View>
        </View>
      </View>
    </View>
  );
}

/** A 48dp toolbar choice with a ring when selected. */
function Choice({ label, selected, onPress, children }: { label: string; selected: boolean; onPress: () => void; children: ReactNode }) {
  const { colors, space, radius } = useTheme();
  const target = space.xxl + space.lg;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        width: target,
        height: target,
        alignItems: "center",
        justifyContent: "center",
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <View
        style={{
          width: space.xxl,
          height: space.xxl,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: radius.pill,
          borderWidth: selected ? 2 : 0,
          borderColor: colors.accent,
        }}
      >
        {children}
      </View>
    </Pressable>
  );
}

function Dot({ diameter, color }: { diameter: number; color: string }) {
  const { radius } = useTheme();
  return <View style={{ width: diameter, height: diameter, borderRadius: radius.pill, backgroundColor: color }} />;
}
