import { applyPlan } from "./apply-plan";
import type { Notifier } from "./types";

const CONTENT = { title: "T", body: "B" };
const at = new Date(2026, 10, 13, 9, 0);

function fake(scheduled: string[]) {
  const calls: string[] = [];
  const batches: { id: string; at: Date }[][] = [];
  const n = {
    scheduledIds: async (prefix: string) => {
      calls.push(`scheduledIds:${prefix}`);
      return scheduled;
    },
    cancel: async (id: string) => void calls.push(`cancel:${id}`),
    scheduleManyAt: async (items: readonly { id: string; at: Date }[]) => {
      calls.push(`batch:${items.length}`);
      batches.push([...items]);
    },
  } as unknown as Notifier;
  return { n, calls, batches };
}

describe("applyPlan", () => {
  it("cancels stale ids first, then schedules the missing ones in one batch", async () => {
    const { n, calls, batches } = fake(["x.a", "x.b"]);
    await applyPlan(n, "x.", [{ id: "x.b", at }, { id: "x.c", at }], CONTENT);
    expect(calls).toEqual(["scheduledIds:x.", "cancel:x.a", "batch:1"]);
    expect(batches[0]).toEqual([{ id: "x.c", at }]);
  });

  it("with an unchanged plan only reads what is scheduled", async () => {
    const { n, calls } = fake(["x.a", "x.b"]);
    await applyPlan(n, "x.", [{ id: "x.a", at }, { id: "x.b", at }], CONTENT);
    expect(calls).toEqual(["scheduledIds:x."]);
  });
});
