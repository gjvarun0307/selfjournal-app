import { numberText } from "./field-text";

describe("numberText", () => {
  it("puts the unit after the number", () => expect(numberText(62, "h")).toBe("62 h"));
  it("shows the bare number without a unit", () => expect(numberText(62)).toBe("62"));
});
