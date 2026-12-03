import { useLocalSearchParams } from "expo-router";

import { FrameScreen } from "@/plugins/journal/canvas/screens/frame-screen";

export default function FrameRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <FrameScreen id={id} />;
}
