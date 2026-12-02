import { useLocalSearchParams } from "expo-router";

import { BehaviourFormScreen } from "@/plugins/recovery/screens/behaviour-form-screen";

export default function EditBehaviourRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BehaviourFormScreen id={id} />;
}
