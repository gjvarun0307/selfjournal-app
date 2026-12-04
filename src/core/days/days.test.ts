// Tests run in Europe/London (jest-global-setup.js), which has DST changes.

import { addMonths, dayKey, isDayKey, dayLabel, daysBetween, shiftDay, weekStart, weekday } from "./days";

describe("days", () => {
  it("shifts across the spring DST change", () => {
    expect(shiftDay("2026-03-28", 1)).toBe("2026-03-29");
    expect(shiftDay("2026-03-29", 1)).toBe("2026-03-30");
  });
  it("shifts across the autumn DST change", () => {
    expect(shiftDay("2026-10-24", 1)).toBe("2026-10-25");
    expect(shiftDay("2026-10-25", 1)).toBe("2026-10-26");
    expect(shiftDay("2026-10-26", -1)).toBe("2026-10-25");
  });
  it("crosses year boundaries", () => {
    expect(shiftDay("2026-01-01", -1)).toBe("2025-12-31");
  });
  it("formats a local date as a key", () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
  it("labels today and yesterday", () => {
    expect(dayLabel("2026-05-10", "2026-05-10")).toBe("Today");
    expect(dayLabel("2026-05-09", "2026-05-10")).toBe("Yesterday");
  });
  it("labels other days, adding the year when it differs", () => {
    expect(dayLabel("2026-05-01", "2026-05-10")).not.toMatch(/2026/);
    expect(dayLabel("2025-05-01", "2026-05-10")).toMatch(/2025/);
  });
});

describe("week helpers", () => {
  it("weekday is 1 for Monday and 7 for Sunday", () => {
    expect(weekday("2026-11-16")).toBe(1);
    expect(weekday("2026-11-15")).toBe(7);
  });

  it("weekStart returns that week's Monday, across DST changes too", () => {
    expect(weekStart("2026-11-15")).toBe("2026-11-09");
    expect(weekStart("2026-11-16")).toBe("2026-11-16");
    expect(weekStart("2026-03-29")).toBe("2026-03-23");
    expect(weekStart("2026-10-25")).toBe("2026-10-19");
  });

  it("daysBetween counts calendar days across a DST change", () => {
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
    expect(daysBetween("2026-10-26", "2026-10-24")).toBe(-2);
  });

  it("addMonths clamps to the month's last day", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-11-13", 12)).toBe("2027-11-13");
  });
});

describe("isDayKey", () => {
  it("accepts real days only", () => {
    expect(isDayKey("2026-05-10")).toBe(true);
    expect(isDayKey("2024-02-29")).toBe(true);
    expect(isDayKey("2026-02-30")).toBe(false);
    expect(isDayKey("2026-13-01")).toBe(false);
    expect(isDayKey("2026-5-1")).toBe(false);
    expect(isDayKey("yesterday")).toBe(false);
  });
});
