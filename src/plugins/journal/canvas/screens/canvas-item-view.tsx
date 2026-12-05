import { PixelRatio, Text, View, type LayoutChangeEvent } from "react-native";

import { MediaImage } from "@/core/media/media-image";
import { useTheme } from "@/theme/use-theme";
import type { JournalEntry } from "../../journal-service";
import { LinkChips } from "../../screens/link-chip";
import { Rating, starSizeToFit } from "../../screens/rating";
import { numberText } from "../../field-text";
import { FONT } from "../text-size";
import { TAPE_HEIGHT, type CanvasItem } from "../types";
import { DoodleView, GifView, StickerView, TapeStrip, TapeView } from "./decor-views";

/** The stored value of a field item as text, or null when the field is empty. */
function fieldText(entry: JournalEntry | undefined, source: string | null, unit?: string): string | null {
  const v = source ? entry?.fields[source] : undefined;
  if (v === undefined || v === null || v === "") return null;
  return typeof v === "number" ? numberText(v, unit) : String(v);
}

/** Thumb at or below this many device pixels of width, full above. */
const THUMB_MAX_PX = 640;

/**
 * One canvas item, positioned on a page `widthPx` wide. Everything in it is sized from page units
 * (`item.font × widthPx`), so a pinch scales it and the page looks the same on another phone. Text kinds
 * and links have automatic height and report it (in page units) through `onTextHeight`.
 */
export function CanvasItemView({
  item,
  entry,
  widthPx,
  onTextHeight,
  animate = true,
  unit,
}: {
  item: CanvasItem;
  entry?: JournalEntry;
  widthPx: number;
  onTextHeight?: (id: string, h: number) => void;
  /** Whether a GIF may play; off, it shows its still. */
  animate?: boolean;
  /** The unit of a number field item, shown after the value ("62 h"). */
  unit?: string;
}) {
  const { colors, radius, fontFamily } = useTheme();
  const pad = 0.02 * widthPx;
  const box = {
    position: "absolute" as const,
    left: item.x * widthPx,
    top: item.y * widthPx,
    width: item.w * widthPx,
    transform: [{ rotate: `${item.rotation}deg` }],
  };
  const fixed = { ...box, height: item.h * widthPx };
  const reportHeight = (e: LayoutChangeEvent) => onTextHeight?.(item.id, e.nativeEvent.layout.height / widthPx);
  const fontSize = (item.font ?? FONT.note) * widthPx;

  // Centred on the box's top-right corner, half outside it, so it never covers the first line's end.
  const cornerPx = 0.06 * widthPx;
  const corner = item.style.corner ? (
    <View
      testID={`corner-${item.id}`}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        position: "absolute",
        top: -cornerPx / 2,
        right: -cornerPx / 2,
        width: cornerPx,
        height: cornerPx,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: 0.05 * widthPx }}>{item.style.corner}</Text>
    </View>
  ) : null;

  const slip = (text: string, tint: string | undefined, hand: boolean) => (
    <View
      testID={`canvas-item-${item.id}`}
      onLayout={reportHeight}
      style={{
        ...box,
        padding: pad,
        borderRadius: radius.sm,
        backgroundColor: tint ?? colors.surface,
      }}
    >
      <Text style={{ color: colors.text, fontSize, fontFamily: hand ? fontFamily.hand : undefined }}>{text}</Text>
      {corner}
    </View>
  );

  switch (item.kind) {
    case "field": {
      const role = item.style.role ?? "note";
      if (role === "rating") {
        const raw = entry && item.source ? entry.fields[item.source] : undefined;
        if (typeof raw !== "number") return null;
        const star = Math.min((item.font ?? FONT.rating) * widthPx, starSizeToFit(item.w * widthPx));
        return (
          <View testID={`canvas-item-${item.id}`} style={fixed}>
            <Rating value={raw} size={star} />
          </View>
        );
      }
      const text = fieldText(entry, item.source, unit);
      if (text === null) return null;
      if (role === "title") {
        return (
          <View testID={`canvas-item-${item.id}`} onLayout={reportHeight} style={box}>
            <Text style={{ color: colors.canvas.ink, fontSize, fontWeight: "700" }}>{text}</Text>
            {corner}
          </View>
        );
      }
      if (role === "tag") {
        return (
          <View testID={`canvas-item-${item.id}`} onLayout={reportHeight} style={box}>
            <Text
              style={{
                alignSelf: "flex-start",
                color: colors.text,
                fontSize,
                backgroundColor: colors.surfaceAlt,
                borderRadius: radius.pill,
                paddingHorizontal: pad,
              }}
            >
              {text}
            </Text>
          </View>
        );
      }
      // Linked notes are always handwritten, matching `arrange`.
      return slip(text, item.style.tint ? colors.tints[item.style.tint] : undefined, true);
    }
    case "text":
      return slip(item.body ?? "", item.style.tint ? colors.tints[item.style.tint] : undefined, item.style.hand === true);
    case "photo":
    case "photo_day": {
      if (!item.source) return null;
      const matPx = item.style.mat === false ? 0 : 0.012 * widthPx;
      const size = item.w * widthPx * PixelRatio.get() > THUMB_MAX_PX ? "full" : "thumb";
      return (
        <View
          testID={`canvas-item-${item.id}`}
          style={{ ...fixed, padding: matPx, backgroundColor: matPx ? colors.canvas.mat : undefined, borderRadius: radius.sm }}
        >
          <MediaImage id={item.source} size={size} style={{ width: "100%", height: "100%", aspectRatio: undefined }} />
          {item.kind === "photo" && item.style.tape ? (
            <View
              testID={`photo-tape-${item.id}`}
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
              style={{
                position: "absolute",
                left: (item.w * widthPx * 0.6) / 2,
                top: -(TAPE_HEIGHT * widthPx) / 2,
                width: 0.4 * item.w * widthPx,
                height: TAPE_HEIGHT * widthPx,
                transform: [{ rotate: "-6deg" }],
              }}
            >
              <TapeStrip color={item.style.tape} wPx={0.4 * item.w * widthPx} hPx={TAPE_HEIGHT * widthPx} />
            </View>
          ) : null}
        </View>
      );
    }
    case "sticker":
      return <StickerView item={item} widthPx={widthPx} />;
    case "tape":
      return <TapeView item={item} widthPx={widthPx} />;
    case "gif":
      return <GifView item={item} widthPx={widthPx} animate={animate} />;
    case "doodle":
      return <DoodleView item={item} widthPx={widthPx} />;
    case "links":
      if (!entry || entry.links.length === 0) return null;
      return (
        <View testID={`canvas-item-${item.id}`} onLayout={reportHeight} style={box}>
          <LinkChips links={entry.links} fontSize={(item.font ?? FONT.links) * widthPx} />
        </View>
      );
  }
}
