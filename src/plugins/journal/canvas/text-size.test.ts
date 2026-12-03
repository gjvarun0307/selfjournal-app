import { estimateTextHeight, FONT, itemKey } from "./text-size";

describe("estimateTextHeight", () => {
  it("counts an empty string as one line", () => {
    expect(estimateTextHeight("", 0.5, 0.042, false)).toBeCloseTo(0.042 * 1.35);
  });
  it("wraps by characters per line and adds slip padding", () => {
    const text = "a".repeat(100);
    expect(estimateTextHeight(text, 0.5, FONT.note, false)).toBeCloseTo(5 * 0.042 * 1.35);
    expect(estimateTextHeight(text, 0.5, FONT.note, true)).toBeCloseTo(5 * 0.042 * 1.35 + 0.04);
  });
  it("counts each newline-separated line", () => {
    expect(estimateTextHeight("a\nb", 0.5, 0.042, false)).toBeCloseTo(2 * 0.042 * 1.35);
  });
});

describe("itemKey", () => {
  it("joins kind and source", () => {
    expect(itemKey("field", "remember")).toBe("field:remember");
    expect(itemKey("photo", "m1")).toBe("photo:m1");
    expect(itemKey("links", null)).toBe("links:");
    expect(itemKey("links", "")).toBe("links:");
  });
});
