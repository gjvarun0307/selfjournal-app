import type { HabitInput } from "./types";

export type Starter = Pick<HabitInput, "name" | "emoji" | "frequency" | "timeOfDay" | "tinyVersion">;

/** "A few to start with" in the emoji sheet. */
export const STARTER_EMOJI = ["🎵", "🎨", "🏃", "🧘", "🌱", "✍️", "🍎", "💧"];

/** The flat starter list from design §7.1. A starter only pre-fills the form. */
export const STARTERS: Starter[] = [
  { name: "Drink a glass of water", emoji: "💧", frequency: { kind: "daily" }, timeOfDay: "morning", tinyVersion: "One glass" },
  { name: "Read a few pages", emoji: "📖", frequency: { kind: "daily" }, timeOfDay: "evening", tinyVersion: "One page" },
  { name: "Go for a walk", emoji: "🚶", frequency: { kind: "weekly", target: 4 }, timeOfDay: "any", tinyVersion: "Around the block" },
  { name: "Stretch", emoji: "🧘", frequency: { kind: "daily" }, timeOfDay: "morning", tinyVersion: "One minute" },
  { name: "Brush teeth at night", emoji: "🪥", frequency: { kind: "daily" }, timeOfDay: "evening", tinyVersion: null },
  { name: "Practise an instrument", emoji: "🎵", frequency: { kind: "weekly", target: 4 }, timeOfDay: "any", tinyVersion: "5 minutes" },
];
