import { HeaderHeightContext } from "expo-router/react-navigation";
import { useContext, type ReactNode } from "react";
import { KeyboardAvoidingView } from "react-native";

import { useTheme } from "@/theme/use-theme";

/**
 * The root of a form screen (a ScrollView and a bottom bar). Expo apps are edge-to-edge, so Android no
 * longer resizes the window for the soft keyboard: this pads the screen by the keyboard's height, which
 * keeps the bottom bar above it and shrinks the ScrollView so the focused field can scroll into view.
 */
export function KeyboardForm({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  // The header sits above this view; outside a navigator with a header there is none.
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  return (
    <KeyboardAvoidingView
      testID="keyboard-form"
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      {children}
    </KeyboardAvoidingView>
  );
}
