import { getLocales } from "expo-localization";

import { currencySymbol } from "./locale";

const mockedGetLocales = jest.mocked(getLocales);

describe("currencySymbol", () => {
  it("uses the phone's first locale", () => {
    expect(currencySymbol()).toBe("₹");
  });

  it("falls back to empty when the locale has no currency", () => {
    const [first] = mockedGetLocales();
    mockedGetLocales.mockReturnValueOnce([{ ...first, currencySymbol: null }]);
    expect(currencySymbol()).toBe("");
  });
});
