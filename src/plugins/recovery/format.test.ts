import { formatDayCount, formatWin, winLine } from "./format";
import type { Win } from "./types";

describe("formatWin", () => {
  it("shows money as a whole, grouped amount after the symbol", () => {
    expect(formatWin("money", 4300.4, "₹", "saved")).toBe("₹4,300 saved");
    expect(formatWin("money", 1234567.5, "$", "saved")).toBe("$1,234,568 saved");
    expect(formatWin("money", 0, "€", "saved")).toBe("€0 saved");
  });

  it("rolls time up into days, hours and minutes", () => {
    expect(formatWin("time", 86, "hours", "of time back")).toBe("3 days 14 hours of time back");
    expect(formatWin("time", 320, "minutes", "of time back")).toBe("5 hours 20 minutes of time back");
    expect(formatWin("time", 0.75, "hours", "of time back")).toBe("45 minutes of time back");
  });

  it("uses singulars and leaves out zero parts", () => {
    expect(formatWin("time", 25 + 1 / 60, "hours", "back")).toBe("1 day 1 hour 1 minute back");
    expect(formatWin("time", 48, "hours", "back")).toBe("2 days back");
  });

  it("rounds time to whole minutes before rolling up", () => {
    expect(formatWin("time", 59.6, "minutes", "back")).toBe("1 hour back");
  });

  it("says 0 minutes when there is no time yet", () => {
    expect(formatWin("time", 0, "hours", "of time back")).toBe("0 minutes of time back");
  });

  it("shows counts as whole numbers", () => {
    expect(formatWin("count", 14.9, "nails", "not bitten")).toBe("14 nails not bitten");
  });

  it("never doubles spaces for empty parts", () => {
    expect(formatWin("count", 3, "", "cigarettes not smoked")).toBe("3 cigarettes not smoked");
    expect(formatWin("count", 3, "drinks", "")).toBe("3 drinks");
    expect(formatWin("money", 50, "₹", "")).toBe("₹50");
    expect(formatWin("time", 2, "hours", "")).toBe("2 hours");
  });
});

describe("formatDayCount", () => {
  it("uses the singular for one day", () => {
    expect(formatDayCount(1)).toBe("1 day");
    expect(formatDayCount(44)).toBe("44 days");
  });
});

describe("winLine", () => {
  const win = (over: Partial<Win> = {}): Win => ({
    id: "w1",
    position: 0,
    kind: "money",
    unit: "₹",
    object: "saved",
    per: "day",
    rates: [{ effectiveFrom: null, amount: 120 }],
    ...over,
  });

  it("shows the running total once there is one", () => {
    expect(winLine(win(), 360)).toBe("₹360 saved");
  });

  it("never shows a 0: a total that rounds to zero shows what it adds each day instead", () => {
    expect(winLine(win(), 0)).toBe("Each day: ₹120 saved");
    expect(winLine(win(), 0.4)).toBe("Each day: ₹120 saved");
    expect(winLine(win({ kind: "time", unit: "hours", object: "of time back", rates: [{ effectiveFrom: null, amount: 2 }] }), 0)).toBe(
      "Each day: 2 hours of time back",
    );
  });

  it("uses the newest amount and the week for a weekly win", () => {
    const bottles = win({
      kind: "count",
      unit: "bottles",
      object: "not bought",
      per: "week",
      rates: [
        { effectiveFrom: null, amount: 2 },
        { effectiveFrom: "2026-11-20", amount: 1 },
      ],
    });
    // 6 days of a weekly 1 is 0.86, which floors to 0.
    expect(winLine(bottles, 6 / 7)).toBe("Each week: 1 bottles not bought");
    expect(winLine(bottles, 1)).toBe("1 bottles not bought");
  });
});
