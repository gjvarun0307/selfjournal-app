import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { StyleSheet } from "react-native";

import { tokens } from "@/theme/tokens";

import { AMOUNT_NEEDED_DAY, AMOUNT_NEEDED_WEEK, REMOVE_WIN, WinsEditor, newWinDraft, type WinDraft } from "./wins-editor";

jest.mock("@/core/locale", () => ({ currencySymbol: () => "₹" }));

const onChanges: WinDraft[][] = [];

function Harness({ initial, showMissing = false }: { initial: WinDraft[]; showMissing?: boolean }) {
  const [wins, setWins] = useState(initial);
  return (
    <WinsEditor
      value={wins}
      showMissing={showMissing}
      onChange={(next) => {
        onChanges.push(next);
        setWins(next);
      }}
    />
  );
}

const existing = (over: Partial<WinDraft> = {}): WinDraft => ({
  ...newWinDraft("money"),
  id: "win-1",
  amount: "120",
  ...over,
});

const selected = (testID: string) => screen.getByTestId(testID).props.accessibilityState?.selected === true;

beforeEach(() => {
  onChanges.length = 0;
});

describe("WinsEditor", () => {
  it("a new money win starts with the phone's currency and 'saved'", async () => {
    await render(<Harness initial={[]} />);
    await fireEvent.press(screen.getByLabelText("Add a win"));

    expect(selected("win-0-kind-money")).toBe(true);
    expect(screen.getByTestId("win-0-unit").props.value).toBe("₹");
    expect(screen.getByTestId("win-0-object").props.value).toBe("saved");
    expect(screen.getByTestId("win-0-amount").props.value).toBe("");
    expect(selected("win-0-per-day")).toBe(true);
  });

  it("shows a live preview line once there's an amount", async () => {
    await render(<Harness initial={[newWinDraft("money")]} />);
    expect(screen.queryByTestId("win-0-preview")).toBeNull();

    await fireEvent.changeText(screen.getByTestId("win-0-amount"), "120");
    expect(screen.getByTestId("win-0-preview").props.children).toBe("Each day: ₹120 saved");

    await fireEvent.press(screen.getByTestId("win-0-per-week"));
    expect(screen.getByTestId("win-0-preview").props.children).toBe("Each week: ₹120 saved");
  });

  it("the amount keyboard is decimal for money and time, whole numbers for a count", async () => {
    await render(<Harness initial={[newWinDraft("money")]} />);
    expect(screen.getByTestId("win-0-amount").props.keyboardType).toBe("decimal-pad");
    await fireEvent.changeText(screen.getByTestId("win-0-amount"), "1,5x");
    expect(screen.getByTestId("win-0-amount").props.value).toBe("1.5");

    await fireEvent.press(screen.getByTestId("win-0-kind-count"));
    expect(screen.getByTestId("win-0-amount").props.keyboardType).toBe("number-pad");
    expect(screen.getByTestId("win-0-amount").props.value).toBe("1");
    await fireEvent.changeText(screen.getByTestId("win-0-amount"), "12.5");
    expect(screen.getByTestId("win-0-amount").props.value).toBe("125");
  });

  it("time picks Hours or Minutes and previews the rolled-up total", async () => {
    await render(<Harness initial={[newWinDraft("money")]} />);
    await fireEvent.press(screen.getByTestId("win-0-kind-time"));
    expect(selected("win-0-unit-hours")).toBe(true);
    expect(screen.getByTestId("win-0-object").props.value).toBe("of time back");

    await fireEvent.changeText(screen.getByTestId("win-0-amount"), "1.5");
    expect(screen.getByTestId("win-0-preview").props.children).toBe("Each day: 1 hour 30 minutes of time back");
    await fireEvent.press(screen.getByTestId("win-0-unit-minutes"));
    expect(onChanges.at(-1)![0].unit).toBe("minutes");
  });

  it("a count takes free-text units and starts with an empty object", async () => {
    await render(<Harness initial={[newWinDraft("money")]} />);
    await fireEvent.press(screen.getByTestId("win-0-kind-count"));
    expect(screen.getByTestId("win-0-unit").props.value).toBe("");
    expect(screen.getByTestId("win-0-object").props.value).toBe("");
    await fireEvent.changeText(screen.getByTestId("win-0-unit"), "nails");
    await fireEvent.changeText(screen.getByTestId("win-0-object"), "not bitten");
    await fireEvent.changeText(screen.getByTestId("win-0-amount"), "10");
    expect(screen.getByTestId("win-0-preview").props.children).toBe("Each day: 10 nails not bitten");
  });

  it("switching kind keeps an object the user wrote", async () => {
    await render(<Harness initial={[newWinDraft("money")]} />);
    await fireEvent.changeText(screen.getByTestId("win-0-object"), "for a trip");
    await fireEvent.press(screen.getByTestId("win-0-kind-count"));
    expect(screen.getByTestId("win-0-object").props.value).toBe("for a trip");
  });

  it("three wins hide Add a win", async () => {
    await render(<Harness initial={[newWinDraft("money"), newWinDraft("time")]} />);
    expect(screen.getByLabelText("Add a win")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Add a win"));
    expect(screen.getByTestId("win-2-amount")).toBeTruthy();
    expect(screen.queryByLabelText("Add a win")).toBeNull();
  });

  it("removes a new win straight away", async () => {
    await render(<Harness initial={[newWinDraft("money"), newWinDraft("time")]} />);
    await fireEvent.press(screen.getByTestId("win-0-remove"));
    expect(screen.queryByText(REMOVE_WIN)).toBeNull();
    expect(onChanges.at(-1)!.map((w) => w.kind)).toEqual(["time"]);
  });

  it("asks before removing a saved win; Keep it leaves it", async () => {
    await render(<Harness initial={[existing()]} />);
    await fireEvent.press(screen.getByTestId("win-0-remove"));
    expect(REMOVE_WIN).toBe("Remove this win? Its total goes too.");
    expect(screen.getByText(REMOVE_WIN)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Keep it"));
    expect(screen.queryByText(REMOVE_WIN)).toBeNull();
    expect(onChanges).toEqual([]);

    await fireEvent.press(screen.getByTestId("win-0-remove"));
    await fireEvent.press(screen.getByLabelText("Remove"));
    expect(onChanges.at(-1)).toEqual([]);
  });

  it("with showMissing, an empty amount gets a calm note in textMuted", async () => {
    await render(<Harness initial={[newWinDraft("money"), { ...newWinDraft("money"), per: "week" }]} showMissing />);
    const line = screen.getByText(AMOUNT_NEEDED_DAY);
    expect(AMOUNT_NEEDED_DAY).toBe("Add how much one day gives back.");
    expect(StyleSheet.flatten(line.props.style).color).toBe(tokens.light.textMuted);
    expect(screen.getByText(AMOUNT_NEEDED_WEEK)).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId("win-0-amount"), "50");
    expect(screen.queryByText(AMOUNT_NEEDED_DAY)).toBeNull();
  });
});
