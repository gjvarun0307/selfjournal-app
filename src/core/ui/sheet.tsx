import { useContext, useEffect, useEffectEvent, type ReactNode } from "react";
import {
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
} from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useTheme } from "@/theme/use-theme";

const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * Props for the content container behind a sheet: while the sheet is open, screen readers skip
 * what is behind it (the sheet's panel is a modal view, but sibling content stays reachable on Android).
 */
export function sheetBehindProps(open: boolean): {
  importantForAccessibility: "no-hide-descendants" | "auto";
} {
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
  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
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
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colors.scrim, opacity: 0.4 },
          ]}
        />
      </Animated.View>
      {/* Edge-to-edge Android doesn't resize the window for the keyboard: pad by its height so the panel sits above it. */}
      <KeyboardAvoidingView
        testID="sheet-keyboard-avoider"
        behavior="padding"
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { justifyContent: "flex-end" }]}
      >
        <Animated.View
          entering={SlideInDown.duration(300).easing(EASE_SHEET)}
          exiting={SlideOutDown.duration(200).easing(EASE_OUT)}
          accessibilityViewIsModal
          style={{
            maxHeight: "92%",
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            borderCurve: "continuous",
            paddingTop: space.sm,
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
          {/* Tall content (or a short space above the keyboard) scrolls, so fields and buttons stay reachable. */}
          <ScrollView
            testID="sheet-scroll"
            keyboardShouldPersistTaps="handled"
            bounces={false}
            style={{ flexShrink: 1 }}
            contentContainerStyle={{
              paddingHorizontal: space.xl,
            paddingTop: space.md,
              paddingBottom: space.xl + (insetBottom ? bottomInset : 0),
              gap: space.md,
            }}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}
