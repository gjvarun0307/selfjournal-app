import { Linking, Pressable, Text } from "react-native";

import { useTheme } from "@/theme/use-theme";

/**
 * A web search that names no behaviour; Google localises it by the phone's region (design §10). The app
 * sends nothing itself: the browser opens it, and only when tapped.
 */
export const SUPPORT_URL = "https://www.google.com/search?q=support+helpline+near+me";

/** The quiet "Need support?" text link at the bottom of Recovery screens. */
export function SupportLink() {
  const { colors, space, font } = useTheme();
  const open = () => {
    Linking.openURL(SUPPORT_URL).catch((e: unknown) => console.warn("[Recovery] couldn't open the support search", e));
  };
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="Opens a search for support helplines in your browser"
      onPress={open}
      style={{ alignSelf: "center", minHeight: space.xxl + space.lg, justifyContent: "center", paddingHorizontal: space.lg }}
    >
      <Text style={{ color: colors.textMuted, fontSize: font.small, textDecorationLine: "underline" }}>Need support?</Text>
    </Pressable>
  );
}
