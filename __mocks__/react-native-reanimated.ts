// Native-free stand-in. Reanimated 4.7's own JS fallback throws on import under jest-expo's native
// platform (`setCSSEventHandler` is not available in JSReanimated), and its `mock` re-imports it.
// Screens only use animated views and layout animations, so plain views and chainable no-op
// builders are enough: tests check what renders, not how it moves.
import { FlatList, Image, ScrollView, Text, View } from "react-native";

type Chain = { [method: string]: (...args: unknown[]) => Chain };

/** A layout-animation builder: every method (`duration`, `easing`, `springify`, ...) returns itself. */
function chain(): Chain {
  const self: Chain = new Proxy({} as Chain, {
    get: (_target, key) => (key === "then" ? undefined : () => self),
  });
  return self;
}

export const FadeIn = chain();
export const FadeOut = chain();
export const SlideInDown = chain();
export const SlideOutDown = chain();
export const SlideInUp = chain();
export const SlideOutUp = chain();
export const LinearTransition = chain();

export const ReduceMotion = { System: "system", Always: "always", Never: "never" };
const curve = () => (t: number) => t;
export const Easing = { bezier: curve, linear: (t: number) => t, out: curve, inOut: curve };
export const cubicBezier = curve;

export const useReducedMotion = () => false;
export const useSharedValue = <T,>(initial: T) => ({ value: initial, get: () => initial, set: () => undefined });
export const useAnimatedStyle = (fn: () => object) => fn();
export const withTiming = <T,>(to: T) => to;
export const withSpring = <T,>(to: T) => to;

// Gesture Handler 3 asks Reanimated whether a config value is a shared value; none are in tests.
export const isSharedValue = (_value: unknown) => false;
// Composed gestures (useExclusiveGestures) merge each gesture's Reanimated handler; JS-thread ones have none.
export const useComposedEventHandler = (_handlers: unknown[]) => undefined;

export const createAnimatedComponent = <C,>(component: C) => component;

const Animated = { View, Text, ScrollView, Image, FlatList, createAnimatedComponent };
export default Animated;
