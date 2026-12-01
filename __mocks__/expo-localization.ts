// Native-free stand-in: tests run as a phone set to English (India), so money shows as "₹".
import type { Locale } from "expo-localization";

const EN_IN: Locale = {
  languageTag: "en-IN",
  languageCode: "en",
  languageScriptCode: null,
  regionCode: "IN",
  languageRegionCode: "IN",
  currencyCode: "INR",
  currencySymbol: "₹",
  languageCurrencyCode: "INR",
  languageCurrencySymbol: "₹",
  decimalSeparator: ".",
  digitGroupingSeparator: ",",
  textDirection: "ltr",
  measurementSystem: "metric",
  temperatureUnit: "celsius",
};

export const getLocales = jest.fn((): [Locale, ...Locale[]] => [EN_IN]);
