import { router } from "expo-router";
import { type ReactNode } from "react";
import { View } from "react-native";

import { InlineConfirm } from "@/core/ui/inline-confirm";
import { PillButton } from "@/core/ui/pill-button";
import { useTheme } from "@/theme/use-theme";
import type { CanvasService } from "../canvas-service";
import type { CanvasDay, CanvasFrame, CanvasItem } from "../types";

/** The bar under the page while something is selected: layering, hide or delete, edit, and Done. */
export function SelectionBar({
  day,
  item,
  frame,
  confirming,
  canvas,
  run,
  onConfirm,
  onEditNote,
  onDone,
}: {
  day: CanvasDay;
  item: CanvasItem | undefined;
  frame: CanvasFrame | undefined;
  confirming: boolean;
  canvas: CanvasService;
  run: (work: Promise<void>) => void;
  onConfirm: (asking: boolean) => void;
  /** Opens the note sheet on a day text note. */
  onEditNote: (item: CanvasItem) => void;
  onDone: () => void;
}) {
  const { colors, space } = useTheme();
  const bar = (children: ReactNode) => (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: space.sm,
        padding: space.md,
        borderTopWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      {children}
    </View>
  );

  if (item && confirming) {
    return (
      <View style={{ padding: space.md, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
        <InlineConfirm
          message="Delete this from the page?"
          confirmLabel="Delete"
          cancelLabel="Keep it"
          onCancel={() => onConfirm(false)}
          onConfirm={() => {
            onConfirm(false);
            run(canvas.removeDayItem(item.id));
          }}
        />
      </View>
    );
  }

  if (item) {
    const entryId = item.entryId;
    return bar(
      <>
        <PillButton variant="outline" label="To front" onPress={() => run(canvas.toFront(item.id))} />
        <PillButton variant="outline" label="To back" onPress={() => run(canvas.toBack(item.id))} />
        {entryId === null ? (
          <>
            <PillButton variant="outline" label="Delete" onPress={() => onConfirm(true)} />
            {item.kind === "text" ? <PillButton variant="outline" label="Edit" onPress={() => onEditNote(item)} /> : null}
          </>
        ) : (
          <>
            <PillButton variant="outline" label="Hide" onPress={() => run(canvas.hide(item.id))} />
            <PillButton
              variant="outline"
              label="Edit"
              onPress={() => router.push({ pathname: "/journal/edit", params: { id: entryId } })}
            />
          </>
        )}
        <PillButton label="Done" onPress={onDone} />
      </>,
    );
  }

  if (!frame) return null;
  const hidden = day.items.filter((i) => i.entryId === frame.entryId && i.hidden).length;
  return bar(
    <>
      <PillButton
        variant="outline"
        label="Edit entry"
        onPress={() => router.push({ pathname: "/journal/edit", params: { id: frame.entryId } })}
      />
      {hidden > 0 ? (
        <PillButton variant="outline" label={`Show hidden (${hidden})`} onPress={() => run(canvas.showHidden(frame.entryId))} />
      ) : null}
      <PillButton label="Done" onPress={onDone} />
    </>,
  );
}
