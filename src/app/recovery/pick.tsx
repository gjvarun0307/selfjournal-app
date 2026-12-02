import { useLocalSearchParams } from "expo-router";

import { dayKey } from "@/core/days/days";
import { PickScreen } from "@/plugins/recovery/screens/pick-screen";

/** Journal's Add entry starts a Recovery type here with `?typeId=&day=`; without a day, it's for today. */
export default function PickBehaviourRoute() {
  const { typeId, day } = useLocalSearchParams<{ typeId?: string; day?: string }>();
  return <PickScreen typeId={typeId || "recovery.note"} day={day || dayKey(new Date())} />;
}
