import { fireEvent, render, screen } from "@testing-library/react-native";

import { NoteSheet } from "./note-sheet";

describe("NoteSheet", () => {
  it("Handwritten selected for a new note; Plain chosen is saved as false", async () => {
    const onSave = jest.fn();
    await render(<NoteSheet visible onSave={onSave} onClose={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Handwritten" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole("button", { name: "Plain" }).props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.changeText(screen.getByLabelText("Note"), "Hello");
    await fireEvent.press(screen.getByRole("button", { name: "Plain" }));
    expect(screen.getByRole("button", { name: "Plain" }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith("Hello", false);
  });

  it("editing keeps the note's own choice", async () => {
    const onSave = jest.fn();
    await render(<NoteSheet visible initial="Old" initialHand={false} onSave={onSave} onClose={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Plain" }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith("Old", false);
  });
});
