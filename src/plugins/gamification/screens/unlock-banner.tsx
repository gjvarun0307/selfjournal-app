import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, Text, View } from "react-native";
import {
  Directions,
  GestureDetector,
  useExclusiveGestures,
  useFlingGesture,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, { Easing, FadeIn, FadeOut, SlideInUp, SlideOutUp, useReducedMotion } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useEnabledPlugins } from "@/core/app-provider";
import { useAppLock } from "@/screens/lock";
import { useTheme } from "@/theme/use-theme";

import { toBanners, type Banner } from "../banners";
import { useGamification } from "../use-gamification";

const STICKER_LINE = "Added to your sticker tray.";

/** How long each banner stays before it leaves on its own. */
export const BANNER_VISIBLE_MS = 4000;

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** How far a finger may move and still count as a tap (points); anything more is a swipe, not a tap. */
const TAP_SLOP = 10;

/** What the banner says (R3): the UI adds the icon; "many" and "level" get a fixed one. */
export function bannerText(b: Banner): string {
  if (b.kind === "unlock") return `${b.icon} ${b.text}`;
  if (b.kind === "many") return `🏆 ${b.text}`;
  return `⭐ ${b.text}`;
}

/**
 * A level-up opens Me: `dismissTo` unwinds the root stack to the tabs screen that is always at its base and selects
 * Me (on device, `navigate` from a pushed screen stacked a second tabs screen). Trophies open the trophy case.
 */
function openBanner(b: Banner): void {
  if (b.kind === "level") router.dismissTo("/me");
  else router.navigate("/gamification/trophies");
}

type Queued = { id: number; banner: Banner };
let nextId = 0;

/**
 * Gamification's overlay (§10): a quiet banner at the top for trophy unlocks and level-ups, one at a
 * time, each for 4 seconds. Tap opens the trophy case (or Me for a level-up); a swipe up or the timer
 * dismisses it. While the app is locked it renders nothing and leaves celebrations in the service's
 * buffer; while the app is away (e.g. behind the grace-period privacy cover) the timer holds, and the
 * banner gets its full time back on return. Celebrations that arrive while a banner shows wait in the buffer and are taken together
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
  const journalOn = useEnabledPlugins().includes("journal");
  const active = useAppActive();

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
  }, [current]);

  // The timer only runs while the app is in front: a banner is never used up behind the privacy cover.
  useEffect(() => {
    if (!current || !active) return;
    const timer = setTimeout(() => setQueue((q) => q.filter((x) => x.id !== current.id)), BANNER_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [current, active]);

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
          extra={journalOn && current.banner.kind !== "level" ? STICKER_LINE : undefined}
          hint={current.banner.kind === "level" ? "Opens Me" : "Opens the trophy case"}
          onOpen={() => {
            dismiss(current.id);
            openBanner(current.banner);
          }}
          onDismiss={() => dismiss(current.id)}
        />
      ) : null}
    </View>
  );
}

function BannerCard({
  text,
  extra,
  hint,
  onOpen,
  onDismiss,
}: {
  text: string;
  /** A muted second line. */
  extra?: string;
  hint: string;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const { colors, space, radius, font } = useTheme();
  const reduced = useReducedMotion();
  // A banner opens at most once, whichever of a tap or TalkBack's activate lands first.
  const opened = useRef(false);
  const open = () => {
    if (opened.current) return;
    opened.current = true;
    onOpen();
  };
  // Both gestures live in Gesture Handler so they can't both fire: the tap waits for the fling to fail,
  // and a fast flick up (which would also lift the finger like a tap) only dismisses. Each fires once,
  // so they run on the JS thread.
  const swipe = useFlingGesture({
    direction: Directions.UP,
    runOnJS: true,
    testID: "unlock-banner-swipe",
    onActivate: () => onDismiss(),
  });
  const tap = useTapGesture({
    maxDistance: TAP_SLOP,
    runOnJS: true,
    testID: "unlock-banner-tap",
    onActivate: () => open(),
  });
  const gesture = useExclusiveGestures(swipe, tap);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        testID="unlock-banner"
        entering={reduced ? FadeIn.duration(200) : SlideInUp.duration(300).easing(EASE_OUT)}
        exiting={reduced ? FadeOut.duration(200) : SlideOutUp.duration(250).easing(EASE_OUT)}
        style={{ maxWidth: "100%" }}
      >
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={extra ? `${text}. ${extra}` : text}
          accessibilityHint={hint}
          // TalkBack's double tap is the "activate" action; it opens the banner like a tap.
          accessibilityActions={[{ name: "activate" }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === "activate") open();
          }}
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
          <View style={{ flexShrink: 1 }}>
            <Text style={{ color: colors.text, fontSize: font.body, fontWeight: "600" }}>{text}</Text>
            {extra ? <Text style={{ color: colors.textMuted, fontSize: font.small }}>{extra}</Text> : null}
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

/** Whether the app is in front. "inactive" and "background" both count as away. */
function useAppActive(): boolean {
  const [active, setActive] = useState(() => AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => sub.remove();
  }, []);
  return active;
}
