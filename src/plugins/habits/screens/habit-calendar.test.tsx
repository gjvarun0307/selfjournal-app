import { fireEvent, render, screen } from "@testing-library/react-native";

import type { DayKey } from "@/core/days/days";

import { HabitCalendar, type DayMark } from "./habit-calendar";

const TODAY: DayKey = "2026-11-13";

function marks(): Map<DayKey, DayMark> {
  return new Map<DayKey, DayMark>([
    ["2026-11-01", { done: true, entryId: null, paused: false }],
    ["2026-11-02", { done: true, entryId: "e-2", paused: false }],
    ["2026-11-03", { done: false, entryId: "e-3", paused: true }],
    ["2026-11-04", { done: false, entryId: null, paused: true }],
    ["2026-11-05", { done: true, entryId: null, paused: true }],
  ]);
}

async function view(opts: { journalOn?: boolean } = {}) {
  const onPressDay = jest.fn();
  const onLongPressDay = jest.fn();
  await render(
    <HabitCalendar
      month={{ year: 2026, month: 11 }}
      days={marks()}
      today={TODAY}
      journalOn={opts.journalOn}
      onPressDay={onPressDay}
      onLongPressDay={onLongPressDay}
    />,
  );
  return { onPressDay, onLongPressDay };
}

const disabled = (label: string) => screen.getByLabelText(label).props.accessibilityState?.disabled === true;

describe("HabitCalendar", () => {
  it("labels done, done with an entry, an entry without a check, and paused days", async () => {
    await view();
    expect(screen.getByLabelText("November 1, done")).toBeTruthy();
    expect(screen.getByLabelText("November 2, done, has a journal entry")).toBeTruthy();
    expect(screen.getByLabelText("November 3, has a journal entry, paused")).toBeTruthy();
    expect(screen.getByLabelText("November 4, paused")).toBeTruthy();
    expect(screen.getByLabelText("November 5, done, paused")).toBeTruthy();
    expect(screen.getByLabelText("November 6")).toBeTruthy();
    expect(screen.getByLabelText("November 13, today")).toBeTruthy();
  });

  it("disables the 14th onwards (the future) and keeps past days and today tappable", async () => {
    const { onPressDay, onLongPressDay } = await view();
    for (const d of [14, 15, 20, 30]) expect(disabled(`November ${d}`)).toBe(true);
    expect(disabled("November 13, today")).toBe(false);
    expect(disabled("November 1, done")).toBe(false);

    await fireEvent.press(screen.getByLabelText("November 1, done"));
    expect(onPressDay).toHaveBeenCalledWith("2026-11-01");
    await fireEvent(screen.getByLabelText("November 4, paused"), "longPress");
    expect(onLongPressDay).toHaveBeenCalledWith("2026-11-04");

    await fireEvent.press(screen.getByLabelText("November 20"));
    expect(onPressDay).toHaveBeenCalledTimes(1);
  });

  it("shows a legend under the days", async () => {
    await view();
    expect(screen.getByText("Done")).toBeTruthy();
    expect(screen.getByText("Done, with a journal entry")).toBeTruthy();
    expect(screen.getByText("Journal entry")).toBeTruthy();
    expect(screen.getByText("Paused")).toBeTruthy();
  });

  it("with Journal off, ignores entries: no entry labels and a journal-free legend", async () => {
    await view({ journalOn: false });
    expect(screen.getByLabelText("November 2, done")).toBeTruthy();
    expect(screen.getByLabelText("November 3, paused")).toBeTruthy();
    expect(screen.queryByText("Done, with a journal entry")).toBeNull();
    expect(screen.queryByText("Journal entry")).toBeNull();
    expect(screen.getByText("Done")).toBeTruthy();
  });
});
