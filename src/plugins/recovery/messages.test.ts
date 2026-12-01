import { CORE_MIGRATIONS } from "@/core/db/core-migrations";
import { runMigrations } from "@/core/db/migrations";
import { createTestDb } from "@/core/db/test-db";
import { createAppSettings } from "@/core/settings/app-settings";

import { milestoneLabel, nextLine, POOLS, type Pool } from "./messages";

const VARS = { since: "Oct 19", label: "30 days" };
const POOL_NAMES: Pool[] = ["slip", "milestone"];

async function settings() {
  const db = createTestDb();
  await runMigrations(db, CORE_MIGRATIONS);
  return createAppSettings(db);
}

describe("message pools", () => {
  it("has enough distinct lines", () => {
    const slip = POOLS.slip.map((line) => line(VARS));
    const milestone = POOLS.milestone.map((line) => line(VARS));
    expect(slip.length).toBeGreaterThanOrEqual(5);
    expect(milestone.length).toBeGreaterThanOrEqual(4);
    expect(new Set(slip).size).toBe(slip.length);
    expect(new Set(milestone).size).toBe(milestone.length);
  });

  it.each(POOL_NAMES)("%s lines stay calm: no exclamation marks, guilt or streak words", (p) => {
    for (const line of POOLS[p].map((l) => l(VARS))) {
      expect(line).not.toMatch(/!|streak|missed|start again|start over|you slipped|fail|should|in a row/i);
      expect(line).not.toMatch(/undefined|null|\$\{/);
      expect(line.trim()).toBe(line);
    }
  });

  it("includes the design's examples", () => {
    const slip = POOLS.slip.map((line) => line(VARS));
    expect(slip).toEqual(
      expect.arrayContaining([
        "Thanks for being honest with yourself. Your wins are still here.",
        "One day doesn't undo the others.",
        "Still in recovery since Oct 19.",
      ]),
    );
    expect(POOLS.milestone.map((line) => line(VARS))).toContain("30 days since Oct 19. That's yours.");
  });
});

describe("milestoneLabel", () => {
  it("words each milestone", () => {
    expect(milestoneLabel("7d")).toBe("One week");
    expect(milestoneLabel("30d")).toBe("30 days");
    expect(milestoneLabel("90d")).toBe("90 days");
    expect(milestoneLabel("6m")).toBe("Six months");
    expect(milestoneLabel("1y")).toBe("One year");
    expect(milestoneLabel("2y")).toBe("2 years");
    expect(milestoneLabel("12y")).toBe("12 years");
  });

  it("rejects an unknown key", () => {
    expect(() => milestoneLabel("5d")).toThrow();
  });
});

describe("nextLine", () => {
  it.each(POOL_NAMES)("never shows the same %s line twice in a row", async (p) => {
    const s = await settings();
    let last = await nextLine(p, VARS, s);
    for (let k = 0; k < 30; k++) {
      const line = await nextLine(p, VARS, s);
      expect(line).not.toBe(last);
      last = line;
    }
  });

  it("remembers the last line per pool", async () => {
    const s = await settings();
    const a = await nextLine("slip", VARS, s, () => 0);
    const b = await nextLine("slip", VARS, s, () => 0);
    expect(a).toBe(POOLS.slip[0](VARS));
    expect(b).toBe(POOLS.slip[1](VARS));
    expect(await s.get("msg.last.slip")).toBe("1");
    expect(await s.get("msg.last.milestone")).toBeNull();
  });

  it("ignores a stored index that no longer fits the pool", async () => {
    const s = await settings();
    await s.set("msg.last.slip", "999");
    expect(await nextLine("slip", VARS, s, () => 0)).toBe(POOLS.slip[0](VARS));
  });

  it("fills in the since date and the milestone label", async () => {
    const s = await settings();
    const line = await nextLine("milestone", { since: "Jan 31", label: "One week" }, s, () => 0);
    expect(line).toContain("One week");
  });

  it("needs a label for a milestone line", async () => {
    const s = await settings();
    await expect(nextLine("milestone", { since: "Oct 19" }, s)).rejects.toThrow();
  });
});
