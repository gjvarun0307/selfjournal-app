import { useContext, useEffect, useRef, type ReactNode } from "react";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, SlideInDown, SlideOutDown } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useTheme } from "@/theme/use-theme";

const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * Props for the content container behind a sheet: while the sheet is open, screen readers skip
 * what is behind it (the sheet's panel is a modal view, but sibling content stays reachable on Android).
 */
export function sheetBehindProps(open: boolean): { importantForAccessibility: "no-hide-descendants" | "auto" } {
  return { importantForAccessibility: open ? "no-hide-descendants" : "auto" };
}

/**
 * A bottom sheet drawn inside the screen's own tree: an absolutely positioned overlay with a dimmed
 * backdrop and a panel that slides up. It is deliberately not an RN `Modal`, so the app-lock overlay
 * always covers it. Tapping the backdrop or Android back closes it. Place it last in a full-size
 * container so it sits above the content.
 *
 * On a stack screen the panel reaches the bottom edge of the phone: pass `insetBottom` to keep its
 * content clear of the navigation bar. (On a tab the tab bar already sits below it.)
 */
export function Sheet({
  visible,
  onClose,
  insetBottom = false,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  insetBottom?: boolean;
  children: ReactNode;
}) {
  const { colors, space, radius } = useTheme();
  // Read the context directly so the sheet still renders without a SafeAreaProvider (0 inset).
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closeRef.current();
      return true;
    });
    return () => sub.remove();
  }, [visible]);

  if (!visible) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View
        entering={FadeIn.duration(200).easing(EASE_OUT)}
        exiting={FadeOut.duration(150).easing(EASE_OUT)}
        style={StyleSheet.absoluteFill}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: 0.4 }]}
        />
      </Animated.View>
      <Animated.View
        entering={SlideInDown.duration(300).easing(EASE_SHEET)}
        exiting={SlideOutDown.duration(200).easing(EASE_OUT)}
        accessibilityViewIsModal
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: colors.surface,
          borderTopLeftRadius: radius.lg,
          borderTopRightRadius: radius.lg,
          borderCurve: "continuous",
          paddingHorizontal: space.xl,
          paddingTop: space.sm,
          paddingBottom: space.xl + (insetBottom ? bottomInset : 0),
          gap: space.md,
        }}
      >
        <View
          style={{
            alignSelf: "center",
            width: space.xxl + space.sm,
            height: space.xs,
            borderRadius: radius.pill,
            backgroundColor: colors.border,
            marginBottom: space.sm,
          }}
        />
        {children}
      </Animated.View>
    </View>
  );
}
