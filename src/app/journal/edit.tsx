import { useLocalSearchParams } from "expo-router";

import { dayKey } from "@/core/days/days";
import { parseNewEntryParams } from "@/core/entry-links";
import { EntryEditorScreen, type EditorMode } from "@/plugins/journal/screens/entry-editor-screen";

/** `?id=` edits a saved entry; otherwise the `NewEntryParams` contract (`@/core/entry-links`) starts a new one. */
export default function EditEntryRoute() {
  const { id, ...rest } = useLocalSearchParams<{ id?: string; day?: string }>();
  let mode: EditorMode;
  if (id) {
    mode = { kind: "edit", id };
  } else {
    // Without a day the entry is for today. Without a type the editor shows its calm "can't be opened" note.
    const day = rest.day || dayKey(new Date());
    const params = parseNewEntryParams({ ...rest, day }) ?? { typeId: "", day };
    mode = { kind: "new", ...params };
  }
  return <EntryEditorScreen mode={mode} />;
}
