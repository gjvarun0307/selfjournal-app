import type { WinInput } from "./types";

export interface RecoveryStarter {
  name: string;
  emoji: string;
  /** Suggested wins with the amount left empty (costs vary). */
  wins: Omit<WinInput, "amount">[];
}

/**
 * The starter list from design §4. A starter only pre-fills the form. Money wins carry an empty unit: fill it
 * from `currencySymbol()` (`@/core/locale`) when the starter is used.
 */
export const STARTERS: RecoveryStarter[] = [
  {
    name: "Smoking",
    emoji: "🚭",
    wins: [
      { kind: "money", unit: "", object: "saved", per: "day" },
      { kind: "time", unit: "hours", object: "of time back", per: "day" },
    ],
  },
  { name: "Vaping", emoji: "💨", wins: [{ kind: "money", unit: "", object: "saved", per: "day" }] },
  { name: "Alcohol", emoji: "🍷", wins: [{ kind: "money", unit: "", object: "saved", per: "week" }] },
  { name: "Social media", emoji: "📱", wins: [{ kind: "time", unit: "hours", object: "of time back", per: "day" }] },
  { name: "Nail biting", emoji: "💅", wins: [{ kind: "count", unit: "nails", object: "not bitten", per: "day" }] },
  { name: "Sugar", emoji: "🍬", wins: [{ kind: "money", unit: "", object: "saved", per: "day" }] },
  { name: "Caffeine", emoji: "☕", wins: [{ kind: "money", unit: "", object: "saved", per: "day" }] },
  { name: "Gambling", emoji: "🎲", wins: [{ kind: "money", unit: "", object: "saved", per: "week" }] },
];
