import { Fragment, type ReactNode } from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Defs, Pattern, Rect as SvgRect } from "react-native-svg";

import { useHost } from "@/core/app-provider";
import { useTheme } from "@/theme/use-theme";
import { overlaps, rectsOverlap } from "../geometry";
import type { CanvasDay, CanvasFrame, CanvasItem, Rect } from "../types";
import { CanvasItemView } from "./canvas-item-view";

const DOT_GAP = 0.04; // page units between grid dots

function FrameView({
  frame,
  name,
  pagePx,
  wrap,
  showLabel,
}: {
  frame: CanvasFrame;
  name: string | undefined;
  pagePx: number;
  wrap?: (node: ReactNode) => ReactNode;
  showLabel: boolean;
}) {
  const { colors, radius, space, font } = useTheme();
  const node = (
    <View
      testID={`canvas-frame-${frame.entryId}`}
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: frame.x * pagePx,
        top: frame.y * pagePx,
        width: frame.w * pagePx,
        height: frame.h * pagePx,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: colors.canvas.frameLine,
        borderRadius: radius.md,
      }}
    >
      {showLabel && name ? (
        <Text
          importantForAccessibility="no"
          numberOfLines={1}
          style={{
            position: "absolute",
            top: -font.small,
            left: space.md,
            paddingHorizontal: space.xs,
            backgroundColor: colors.canvas.paper,
            color: colors.textMuted,
            fontSize: font.small,
          }}
        >
          {name}
        </Text>
      ) : null}
    </View>
  );
  return <>{wrap ? wrap(node) : node}</>;
}

/**
 * A day's canvas, read-only: paper with a dot grid, frames, then items in z order. With `crop` (page
 * units) only that rectangle shows, scaled so its width fills `widthPx`; frames and items wholly outside it
 * aren't drawn, so TalkBack reads only what shows. With `visible`, GIFs outside it show their still.
 */
export function CanvasPage({
  day,
  widthPx,
  crop,
  visible,
  onTextHeight,
  renderItem,
  renderFrame,
}: {
  day: CanvasDay;
  widthPx: number;
  crop?: Rect;
  /** The part of the page on screen, in page units. A GIF plays only while it overlaps it; none given, all play. */
  visible?: { top: number; bottom: number };
  onTextHeight?: (id: string, h: number) => void;
  renderItem?: (item: CanvasItem, node: ReactNode) => ReactNode;
  renderFrame?: (frame: CanvasFrame, node: ReactNode) => ReactNode;
}) {
  const { colors } = useTheme();
  const host = useHost();
  const pagePx = crop ? widthPx / crop.w : widthPx;
  const pageHeight = day.height * pagePx;
  const gap = DOT_GAP * pagePx;
  const dot = Math.max(1, pagePx * 0.003);

  const content = (
    <View
      style={{
        width: pagePx,
        height: pageHeight,
        backgroundColor: colors.canvas.paper,
        ...(crop ? { transform: [{ translateX: -crop.x * pagePx }, { translateY: -crop.y * pagePx }] } : null),
      }}
    >
      <Svg width={pagePx} height={pageHeight} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="none">
        <Defs>
          <Pattern id="grid" width={gap} height={gap} patternUnits="userSpaceOnUse">
            <Circle cx={gap / 2} cy={gap / 2} r={dot} fill={colors.canvas.dot} />
          </Pattern>
        </Defs>
        <SvgRect width={pagePx} height={pageHeight} fill="url(#grid)" />
      </Svg>
      {day.frames.filter((f) => !crop || rectsOverlap(f, crop)).map((f) => {
        const typeId = day.entries[f.entryId]?.typeId;
        return (
          <FrameView
            key={f.entryId}
            frame={f}
            name={typeId ? host.entryType(typeId)?.name : undefined}
            pagePx={pagePx}
            showLabel={!crop}
            wrap={renderFrame ? (n) => renderFrame(f, n) : undefined}
          />
        );
      })}
      {day.items
        .filter((i) => !i.hidden && (!crop || overlaps(i, crop)))
        .map((i) => {
          const node = (
            <CanvasItemView
              key={i.id}
              item={i}
              entry={i.entryId ? day.entries[i.entryId] : undefined}
              widthPx={pagePx}
              onTextHeight={onTextHeight}
              unit={
                i.kind === "field" && i.entryId && i.source
                  ? host.entryType(day.entries[i.entryId]?.typeId ?? "")?.fields.find((f) => f.key === i.source)?.unit
                  : undefined
              }
              animate={!visible || overlaps(i, { x: 0, w: 1, y: visible.top, h: visible.bottom - visible.top })}
            />
          );
          return renderItem ? <Fragment key={i.id}>{renderItem(i, node)}</Fragment> : node;
        })}
    </View>
  );

  return (
    <View
      testID="canvas-page"
      style={{ width: widthPx, height: crop ? crop.h * pagePx : pageHeight, overflow: "hidden", backgroundColor: colors.canvas.paper }}
    >
      {content}
    </View>
  );
}
