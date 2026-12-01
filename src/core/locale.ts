import { getLocales } from "expo-localization";

/** The phone's currency symbol ("₹", "$", "€"), or "" when the locale has none. */
export function currencySymbol(): string {
  return getLocales()[0]?.currencySymbol ?? "";
}
