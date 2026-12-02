import { MONTH_NAMES, shortDate } from "./format";

describe("shortDate", () => {
  it("omits the year in the current year", () => {
    expect(shortDate("2026-10-19", "2026-12-01")).toBe("Oct 19");
  });

  it("adds the year in another year", () => {
    expect(shortDate("2025-10-19", "2026-12-01")).toBe("Oct 19, 2025");
  });

  it("has twelve month names", () => {
    expect(MONTH_NAMES).toHaveLength(12);
  });
});
