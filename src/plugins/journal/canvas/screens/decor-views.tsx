import { useId, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import Svg, { Defs, Path, Pattern, Rect as SvgRect } from "react-native-svg";

import { MediaImage } from "@/core/media/media-image";
import { penColor, type TapeColor } from "@/theme/tokens";
import { useTheme } from "@/theme/use-theme";
import { parseDoodle, strokePath } from "../doodle";
import { tapePath } from "../tape-path";
import type { CanvasItem } from "../types";

/** White edge layers stacked under a sticker's glyph: one blurred halo is too faint on light paper. */
const STICKER_EDGE_LAYERS = 3;
const STICKER_SHADOW_OPACITY = 0.5;

/**
 * A sticker from its row alone: the emoji (`body`) at 0.7 of the box, cut out of white paper (the same glyph
 * stacked under itself with a white halo) with a soft shadow round the cut-out, and for an achievement a
 * thin ring in its tier colour. Only the top glyph is drawn visibly; the layers under it show only at the edge.
 */
export function StickerView({ item, widthPx }: { item: CanvasItem; widthPx: number }) {
  const { colors } = useTheme();
  const w = item.w * widthPx;
  const h = item.h * widthPx;
  const tier = item.style.tier;
  const ring = Math.max(1, 0.006 * widthPx);
  const edge = Math.max(2, 0.01 * widthPx);
  // Each layer reaches `pad` past the box and pads its text by as much (same centre), so the shadows have
  // room: Android clips a text shadow at the text's own box.
  const pad = 3 * edge;
  const glyph = { fontSize: 0.7 * w, textAlign: "center" as const, padding: pad };
  const layer = (key: string, children: ReactNode) => (
    <View key={key} pointerEvents="none" style={{ position: "absolute", inset: -pad, alignItems: "center", justifyContent: "center" }}>
      {children}
    </View>
  );
  return (
    <View
      testID={`canvas-item-${item.id}`}
      style={{
        position: "absolute",
        left: item.x * widthPx,
        top: item.y * widthPx,
        width: w,
        height: h,
        alignItems: "center",
        justifyContent: "center",
        transform: [{ rotate: `${item.rotation}deg` }],
      }}
    >
      {tier ? (
        <View
          testID={`sticker-ring-${item.id}`}
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            borderRadius: w / 2,
            borderWidth: ring,
            borderColor: colors.tiers[tier],
          }}
        />
      ) : null}
      {layer(
        "shadow",
        <Text
          testID={`sticker-shadow-${item.id}`}
          importantForAccessibility="no"
          style={{
            ...glyph,
            opacity: STICKER_SHADOW_OPACITY,
            textShadowColor: colors.scrim,
            // Not offset: Android cuts an offset emoji shadow off in a straight line below the glyph.
            textShadowRadius: 2.5 * edge,
            textShadowOffset: { width: 0, height: 0 },
          }}
        >
          {item.body}
        </Text>,
      )}
      {Array.from({ length: STICKER_EDGE_LAYERS }, (_, i) =>
        layer(
          `edge${i}`,
          <Text
            testID={`sticker-edge-${item.id}`}
            importantForAccessibility="no"
            style={{ ...glyph, textShadowColor: colors.canvas.mat, textShadowRadius: edge, textShadowOffset: { width: 0, height: 0 } }}
          >
            {item.body}
          </Text>,
        ),
      )}
      {layer("glyph", <Text style={glyph}>{item.body}</Text>)}
    </View>
  );
}

const TAPE_OPACITY = 0.7;
const STRIPE_OPACITY = 0.18;

/** The washi drawing: torn short ends, the colour at 0.7 opacity and a faint diagonal stripe. */
export function TapeStrip({ color, wPx, hPx }: { color: TapeColor; wPx: number; hPx: number }) {
  const { colors } = useTheme();
  // A name from a corrupt or later-version row draws as kraft, never an undefined fill.
  const fill = colors.canvas.tape[color] ?? colors.canvas.tape.kraft;
  const gap = Math.max(3, hPx / 4);
  const d = tapePath(wPx, hPx);
  const patternId = `tape-stripe-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <View testID="tape-strip" pointerEvents="none" style={{ width: wPx, height: hPx }}>
      <Svg width={wPx} height={hPx}>
        <Defs>
          <Pattern id={patternId} width={gap} height={gap} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <SvgRect width={gap / 2} height={gap} fill={colors.canvas.mat} />
          </Pattern>
        </Defs>
        <Path testID="tape-fill" d={d} fill={fill} opacity={TAPE_OPACITY} />
        <Path d={d} fill={`url(#${patternId})`} opacity={STRIPE_OPACITY} />
      </Svg>
    </View>
  );
}

/** A washi strip from its row alone. */
export function TapeView({ item, widthPx }: { item: CanvasItem; widthPx: number }) {
  return (
    <View
      testID={`canvas-item-${item.id}`}
      style={{
        position: "absolute",
        left: item.x * widthPx,
        top: item.y * widthPx,
        width: item.w * widthPx,
        height: item.h * widthPx,
        transform: [{ rotate: `${item.rotation}deg` }],
      }}
    >
      <TapeStrip color={item.style.tape ?? "kraft"} wPx={item.w * widthPx} hPx={item.h * widthPx} />
    </View>
  );
}

/**
 * A GIF from its row alone. It loads the animated `full` only while `animate` is on and reduced motion is
 * off (expo-image autoplays an animated image by default); otherwise the still `thumb`.
 */
export function GifView({ item, widthPx, animate }: { item: CanvasItem; widthPx: number; animate: boolean }) {
  const reduced = useReducedMotion();
  if (!item.source) return null;
  return (
    <View
      testID={`canvas-item-${item.id}`}
      style={{
        position: "absolute",
        left: item.x * widthPx,
        top: item.y * widthPx,
        width: item.w * widthPx,
        height: item.h * widthPx,
        transform: [{ rotate: `${item.rotation}deg` }],
      }}
    >
      <MediaImage
        id={item.source}
        size={animate && !reduced ? "full" : "thumb"}
        style={{ width: "100%", height: "100%", aspectRatio: undefined }}
      />
    </View>
  );
}

/**
 * A doodle from its row alone: one round-capped path per stroke, its width the stroke's `size` × the box
 * width. A body that doesn't parse (corrupt, or a later version) draws an empty box, still selectable.
 */
export function DoodleView({ item, widthPx }: { item: CanvasItem; widthPx: number }) {
  const { colors } = useTheme();
  const w = item.w * widthPx;
  const h = item.h * widthPx;
  const doodle = parseDoodle(item.body);
  return (
    <View
      testID={`canvas-item-${item.id}`}
      style={{
        position: "absolute",
        left: item.x * widthPx,
        top: item.y * widthPx,
        width: w,
        height: h,
        transform: [{ rotate: `${item.rotation}deg` }],
      }}
    >
      {doodle ? (
        <Svg width={w} height={h}>
          {doodle.strokes.map((s, i) => (
            <Path
              key={i}
              testID={`doodle-stroke-${i}`}
              d={strokePath(s.pts, w, h)}
              stroke={penColor(colors, s.pen)}
              strokeWidth={s.size * w}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}
