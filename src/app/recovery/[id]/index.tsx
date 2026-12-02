import { useLocalSearchParams } from "expo-router";

import { BehaviourScreen } from "@/plugins/recovery/screens/behaviour-screen";

export default function BehaviourRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BehaviourScreen id={id} />;
}
