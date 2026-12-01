import { CORE_MIGRATIONS } from "@/core/db/core-migrations";
import { runMigrations } from "@/core/db/migrations";
import { createTestDb } from "@/core/db/test-db";
import { createAppSettings } from "@/core/settings/app-settings";
import {
  anniversaryLine,
  firstLine,
  milestoneLine,
  nextLine,
  pickIndex,
  POOLS,
  STARTED_TODAY_LINES,
  welcomeBackLine,
  type Pool,
} from "./messages";

const HABITS = [
  { name: "Piano", emoji: "🎹" },
  { name: "Gym", emoji: "🏋️" },
  { name: "Brush teeth at night", emoji: "🪥" },
];
const POOL_NAMES: Pool[] = ["encourage", "journalQuestion", "starting"];

function everyLine(): string[] {
  const out: string[] = [];
  for (const h of HABITS) {
    for (const p of POOL_NAMES) out.push(...POOLS[p].map((line) => line(h)));
    out.push(milestoneLine(30, h), anniversaryLine("3m", h), anniversaryLine("1y", h), firstLine(h), welcomeBackLine(h));
  }
  return out;
}

async function settings() {
  const db = createTestDb();
  await runMigrations(db, CORE_MIGRATIONS);
  return createAppSettings(db);
}

describe("message pools", () => {
  it.each(POOL_NAMES)("%s has at least 12 distinct lines", (p) => {
    const lines = POOLS[p].map((line) => line(HABITS[0]));
    expect(lines.length).toBeGreaterThanOrEqual(12);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("never uses exclamation marks, guilt or streak words", () => {
    for (const line of everyLine()) {
      expect(line).not.toMatch(/!|missed|streak|should|don't break|in a row/i);
      expect(line).not.toMatch(/undefined|null|\$\{/);
      expect(line.trim()).toBe(line);
      expect(line.length).toBeGreaterThan(0);
    }
  });

  it("asks journal questions as questions", () => {
    for (const h of HABITS) for (const line of POOLS.journalQuestion) expect(line(h)).toMatch(/\?$/);
  });
});

describe("single lines", () => {
  const piano = HABITS[0];

  it("milestone counts total days", () => {
    expect(milestoneLine(30, piano)).toBe("That's 30 days of Piano.");
  });

  it("anniversary words the key", () => {
    expect(anniversaryLine("1m", piano)).toBe("One month since you started Piano.");
    expect(anniversaryLine("3m", piano)).toBe("Three months since you started Piano.");
    expect(anniversaryLine("6m", piano)).toBe("Six months since you started Piano.");
    expect(anniversaryLine("9m", piano)).toBe("Nine months since you started Piano.");
    expect(anniversaryLine("1y", piano)).toBe("A year since you started Piano.");
    expect(anniversaryLine("2y", piano)).toBe("Two years since you started Piano.");
    expect(anniversaryLine("10y", piano)).toBe("Ten years since you started Piano.");
    expect(anniversaryLine("25y", piano)).toBe("25 years since you started Piano.");
  });

  it("first and welcome back", () => {
    expect(firstLine(piano)).toBe("The first one. Here's to many more.");
    expect(welcomeBackLine(piano)).toBe("Good to see Piano again.");
  });
});

describe("pickIndex", () => {
  it("never repeats the last index", () => {
    for (let i = 0; i < 1000; i++) {
      const last = i % 12;
      const got = pickIndex(12, last, Math.random);
      expect(got).not.toBe(last);
      expect(got).toBeGreaterThanOrEqual(0);
      expect(got).toBeLessThan(12);
    }
  });

  it("can reach every other index", () => {
    const seen = new Set<number>();
    for (let k = 0; k < 11; k++) seen.add(pickIndex(12, 5, () => k / 11));
    expect([...seen].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11]);
  });

  it("stays in range when random returns its top edge", () => {
    expect(pickIndex(12, null, () => 0.9999999999)).toBe(11);
    expect(pickIndex(12, 11, () => 0.9999999999)).toBe(10);
  });

  it("returns 0 for a pool of one", () => {
    expect(pickIndex(1, 0, Math.random)).toBe(0);
  });
});

describe("nextLine", () => {
  it("never shows the same line twice in a row", async () => {
    const s = await settings();
    const a = await nextLine("encourage", HABITS[0], s, () => 0);
    const b = await nextLine("encourage", HABITS[0], s, () => 0);
    expect(a).not.toBe(b);
    expect(await s.get("msg.last.encourage")).toBe("1");
  });

  it("keeps each pool's last line separately", async () => {
    const s = await settings();
    await nextLine("encourage", HABITS[0], s, () => 0);
    expect(await s.get("msg.last.journalQuestion")).toBeNull();
    await nextLine("journalQuestion", HABITS[0], s, () => 0);
    expect(await s.get("msg.last.journalQuestion")).toBe("0");
  });

  it("ignores a stored index that no longer fits the pool", async () => {
    const s = await settings();
    await s.set("msg.last.starting", "999");
    expect(await nextLine("starting", HABITS[0], s, () => 0)).toBe(POOLS.starting[0](HABITS[0]));
  });

  it("skips the lines it is told to skip, and can still give every other line", async () => {
    const s = await settings();
    const dayItBegan = STARTED_TODAY_LINES.map((l) => l(HABITS[0]));
    expect(dayItBegan).toContain("Anything you'd like to remember about today, the day it began?");
    const seen = new Set<string>();
    for (let k = 0; k < 40; k++) {
      await s.delete("msg.last.starting");
      seen.add(await nextLine("starting", HABITS[0], s, () => k / 40, STARTED_TODAY_LINES));
    }
    for (const line of dayItBegan) expect(seen.has(line)).toBe(false);
    expect(seen.size).toBe(POOLS.starting.length - STARTED_TODAY_LINES.length);
  });

  it("without a skip list, the day-it-began line is still in the starting pool", async () => {
    const s = await settings();
    const line = await nextLine("starting", HABITS[0], s, () => 0.9999999999);
    expect(line).toBe("Anything you'd like to remember about today, the day it began?");
  });

  it("never repeats the last line when skipping", async () => {
    const s = await settings();
    const a = await nextLine("starting", HABITS[0], s, () => 0, STARTED_TODAY_LINES);
    const b = await nextLine("starting", HABITS[0], s, () => 0, STARTED_TODAY_LINES);
    expect(a).not.toBe(b);
  });
});
