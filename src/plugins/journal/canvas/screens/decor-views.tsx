import { Text, View } from "react-native";

import { useTheme } from "@/theme/use-theme";
import type { CanvasItem } from "../types";

/**
 * A sticker from its row alone: the emoji (`body`) at 0.7 of the box, a die-cut white halo and a soft drop
 * shadow, and for an achievement a thin ring in its tier colour.
 */
export function StickerView({ item, widthPx }: { item: CanvasItem; widthPx: number }) {
  const { colors } = useTheme();
  const w = item.w * widthPx;
  const h = item.h * widthPx;
  const tier = item.style.tier;
  const ring = Math.max(1, 0.006 * widthPx);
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
      <Text
        style={{
          fontSize: 0.7 * w,
          textAlign: "center",
          textShadowColor: colors.canvas.mat,
          textShadowRadius: Math.max(2, 0.012 * widthPx),
          textShadowOffset: { width: 0, height: 0 },
        }}
      >
        {item.body}
      </Text>
    </View>
  );
}
