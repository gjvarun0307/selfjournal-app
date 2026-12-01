import type { AppSettings } from "@/core/settings/app-settings";

// Copy rules (design §1, §2, §8.3): warm, kind and plain. No exclamation marks, no
// "you should", no guilt, no "missed", no streaks. Days done are a total, never "in a row".
// A habit's name is free text ("Piano", "Gym", "Brush teeth at night"), so lines use it
// as a title, in places that read naturally for a noun or a whole phrase.

export interface LineHabit {
  name: string;
  emoji: string;
}
export type Line = (h: LineHabit) => string;
export type Pool = "encourage" | "journalQuestion" | "starting";

const dayItBegan: Line = () => "Anything you'd like to remember about today, the day it began?";

/** Starting lines that only fit a habit that starts today. Skip them when its Started date is earlier. */
export const STARTED_TODAY_LINES: readonly Line[] = [dayItBegan];

export const POOLS: Record<Pool, Line[]> = {
  encourage: [
    () => "Nice. That's one more.",
    () => "Done. That counts.",
    () => "A small win, and it's all yours.",
    () => "It doesn't have to be big to count.",
    () => "Big or tiny, it counts the same.",
    () => "That was a kind thing to do for yourself.",
    () => "Little by little, it adds up.",
    () => "You showed up today. That's what matters.",
    () => "Your future self says thank you.",
    () => "Good. Today has a win in it.",
    () => "That's worth feeling good about.",
    (h) => `One more for ${h.name}.`,
    (h) => `${h.emoji} Another good one.`,
    () => "Well done. Really.",
    () => "One more page in the story.",
  ],
  journalQuestion: [
    (h) => `How did it go with ${h.name} today?`,
    () => "Anything worth remembering about today?",
    () => "How did it feel this time?",
    () => "What went well today?",
    () => "Was there a moment you'd like to keep?",
    () => "How are you feeling now that it's done?",
    () => "Want to write a few words about how it went?",
    () => "Did anything surprise you today?",
    () => "What helped you get to it today?",
    () => "Is there a small detail from today worth writing down?",
    () => "Was it any different from last time?",
    (h) => `Any thoughts on ${h.name} today?`,
    () => "What would you tell a friend about how it went?",
    () => "Where were you, and what was it like?",
    () => "How did you feel before, and how do you feel now?",
  ],
  starting: [
    () => "What made you want to begin? It becomes the first page of this habit's story.",
    () => "Every story has a first page. Want to write this one?",
    () => "What are you hoping this brings you?",
    () => "What got you thinking about this?",
    (h) => `Why ${h.name}, and why now?`,
    () => "How are you feeling, right at the start?",
    () => "Who or what nudged you to begin?",
    () => "A few words to your future self about why you started?",
    () => "What would make this feel worth it, a few months from now?",
    () => "Where are you starting from? It's lovely to look back on later.",
    () => "What's the first small step you have in mind?",
    () => "What does this one mean to you right now?",
    () => "If this goes the way you hope, what changes?",
    dayItBegan,
  ],
};

export function milestoneLine(days: number, h: LineHabit): string {
  return `That's ${days} days of ${h.name}.`;
}

const NUMBER_WORDS = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
  "Twenty",
];

/** "3m" -> "Three months", "1y" -> "A year", "25y" -> "25 years". */
function spanWords(key: string): string {
  const m = /^(\d+)([my])$/.exec(key);
  if (!m) throw new Error(`Unknown anniversary key: ${key}`);
  const n = Number(m[1]);
  const unit = m[2] === "m" ? "month" : "year";
  if (n === 1) return unit === "year" ? "A year" : "One month";
  return `${NUMBER_WORDS[n] ?? n} ${unit}s`;
}

export function anniversaryLine(key: string, h: LineHabit): string {
  return `${spanWords(key)} since you started ${h.name}.`;
}

export function firstLine(_h: LineHabit): string {
  return "The first one. Here's to many more.";
}

export function welcomeBackLine(h: LineHabit): string {
  return `Good to see ${h.name} again.`;
}

/** A random index in [0, poolSize), never `last` when there is another choice. */
export function pickIndex(poolSize: number, last: number | null, random: () => number): number {
  if (poolSize <= 1) return 0;
  const draw = (n: number) => Math.min(Math.floor(random() * n), n - 1);
  if (last === null || last < 0 || last >= poolSize) return draw(poolSize);
  const i = draw(poolSize - 1);
  return i >= last ? i + 1 : i;
}

/**
 * A random line from `pool`, never the one shown last from it, and never one of `skip`. Remembers it in
 * `msg.last.<pool>`.
 */
export async function nextLine(
  pool: Pool,
  h: LineHabit,
  settings: AppSettings,
  random: () => number = Math.random,
  skip: readonly Line[] = [],
): Promise<string> {
  const key = `msg.last.${pool}`;
  const stored = await settings.get(key);
  const last = stored !== null && /^\d+$/.test(stored) ? Number(stored) : null;
  const lines = POOLS[pool];
  const allowed = lines.map((_, i) => i).filter((i) => !skip.includes(lines[i]));
  const choices = allowed.length > 0 ? allowed : lines.map((_, i) => i);
  const lastPos = last === null ? -1 : choices.indexOf(last);
  const index = choices[pickIndex(choices.length, lastPos < 0 ? null : lastPos, random)];
  await settings.set(key, String(index));
  return lines[index](h);
}
