import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useContext, useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, Text, View } from "react-native";
import { Directions, GestureDetector, useFlingGesture } from "react-native-gesture-handler";
import Animated, { Easing, FadeIn, FadeOut, SlideInUp, SlideOutUp, useReducedMotion } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";

import { toBanners, type Banner } from "../banners";
import { useGamification } from "../use-gamification";

/** How long each banner stays before it leaves on its own. */
export const BANNER_VISIBLE_MS = 4000;

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** What the banner says (R3): the UI adds the icon; "many" and "level" get a fixed one. */
export function bannerText(b: Banner): string {
  if (b.kind === "unlock") return `${b.icon} ${b.text}`;
  if (b.kind === "many") return `🏆 ${b.text}`;
  return `⭐ ${b.text}`;
}

const routeOf = (b: Banner) => (b.kind === "level" ? "/me" : "/gamification/trophies");

type Queued = { id: number; banner: Banner };
let nextId = 0;

/**
 * Gamification's overlay (§10): a quiet banner at the top for trophy unlocks and level-ups, one at a
 * time, each for 4 seconds. Tap opens the trophy case (or Me for a level-up); a swipe up or the timer
 * dismisses it. While the app is locked it renders nothing and leaves celebrations in the service's
 * buffer. Celebrations that arrive while a banner shows wait in the buffer and are taken together
 * once the queue is empty, so a burst collapses into one "N trophies unlocked".
 */
export function UnlockBanner() {
  const { locked } = useAppLock();
  const gamification = useGamification();
  const { space } = useTheme();
  // Read the context directly so the banner still renders without a SafeAreaProvider (0 inset).
  const topInset = useContext(SafeAreaInsetsContext)?.top ?? 0;
  const [queue, setQueue] = useState<Queued[]>([]);
  const showing = queue.length > 0;

  useEffect(() => {
    if (locked || showing) return;
    const take = () => {
      const waiting = gamification.takeCelebrations();
      if (waiting.length === 0) return;
      const banners = toBanners(waiting).map((banner) => ({ id: ++nextId, banner }));
      // Append: a second notify before this re-renders must not overwrite what the first one took.
      setQueue((q) => [...q, ...banners]);
    };
    take();
    return gamification.subscribe(take);
  }, [locked, showing, gamification]);

  const current = locked ? null : (queue[0] ?? null);
  const dismiss = (id: number) => setQueue((q) => q.filter((x) => x.id !== id));

  useEffect(() => {
    if (!current) return;
    try {
      Haptics.selectionAsync().catch(() => undefined);
    } catch {
      // No haptics on this device: the banner itself is the feedback.
    }
    AccessibilityInfo.announceForAccessibility(bannerText(current.banner));
    const timer = setTimeout(() => setQueue((q) => q.filter((x) => x.id !== current.id)), BANNER_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [current]);

  if (locked) return null;

  // The container stays mounted while unlocked, so the last banner can play its exit.
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        alignItems: "center",
        paddingTop: topInset + space.sm,
        paddingHorizontal: space.lg,
      }}
    >
      {current ? (
        <BannerCard
          key={current.id}
          text={bannerText(current.banner)}
          hint={current.banner.kind === "level" ? "Opens Me" : "Opens the trophy case"}
          onOpen={() => {
            dismiss(current.id);
            router.push(routeOf(current.banner));
          }}
          onDismiss={() => dismiss(current.id)}
        />
      ) : null}
    </View>
  );
}

function BannerCard({
  text,
  hint,
  onOpen,
  onDismiss,
}: {
  text: string;
  hint: string;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  const reduced = useReducedMotion();
  // A flick up puts it away; it fires once, so it runs on the JS thread.
  const swipe = useFlingGesture({
    direction: Directions.UP,
    runOnJS: true,
    testID: "unlock-banner-swipe",
    onActivate: () => onDismiss(),
  });

  return (
    <GestureDetector gesture={swipe}>
      <Animated.View
        testID="unlock-banner"
        entering={reduced ? FadeIn.duration(200) : SlideInUp.duration(300).easing(EASE_OUT)}
        exiting={reduced ? FadeOut.duration(200) : SlideOutUp.duration(250).easing(EASE_OUT)}
        style={{ maxWidth: "100%" }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text}
          accessibilityHint={hint}
          onPress={onOpen}
          style={{
            flexDirection: "row",
            alignItems: "center",
            minHeight: space.xxl + space.lg, // 48dp touch target
            paddingHorizontal: space.lg,
            paddingVertical: space.md,
            borderRadius: radius.pill,
            borderCurve: "continuous",
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          <Text style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>{text}</Text>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}
