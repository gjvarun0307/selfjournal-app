import { formatDayCount, formatWin } from "./format";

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
