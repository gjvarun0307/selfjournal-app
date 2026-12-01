import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { LinkChips } from "./link-chip";

const LONG = "Practise the piano scales slowly before breakfast every day";

describe("LinkChips", () => {
  it("keeps a long label on one line, inside the card's width", async () => {
    await render(<LinkChips links={[{ pluginId: "habits", refId: "h1", label: LONG, emoji: "🎹" }]} />);
    const text = screen.getByText(`🎹 ${LONG}`);
    expect(text.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(text.props.style)).toMatchObject({ flexShrink: 1 });
    expect(StyleSheet.flatten(text.parent!.props.style)).toMatchObject({ maxWidth: "100%", flexShrink: 1 });
  });
});
