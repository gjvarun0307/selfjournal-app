jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import type { AppEvents } from "@/core/events/types";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";
import { createJournalService } from "@/plugins/journal/journal-service";
import { createHabitsService, getHabitsService, HabitInvalidError } from "./habits-service";
import type { HabitInput } from "./types";

// Friday. Its week runs Mon 2026-11-09 .. Sun 2026-11-15.
const TODAY = "2026-11-13";

const EVENTS = [
  "habit.created",
  "habit.completed",
  "habit.uncompleted",
  "habit.weeklyGoalReached",
  "entryLink.labelChanged",
] as const;

function input(over: Partial<HabitInput> = {}): HabitInput {
  return {
    name: "Piano",
    emoji: "🎹",
    tint: "sage",
    frequency: { kind: "daily" },
    timeOfDay: "any",
    tinyVersion: null,
    why: null,
    startedOn: "2026-11-01",
    reminderTimes: [],
    ...over,
  };
}

async function setup() {
  const services = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, services);
  await host.start();
  const ctx = host.contextFor("habits");
  let n = 0;
  let t = 1000;
  const now = () => (t += 10);
  const svc = createHabitsService(ctx, { now, randomId: () => `h-${++n}`, today: () => TODAY });
  const journal = createJournalService(host.contextFor("journal"), (id) => host.entryType(id), {
    now,
    randomId: () => `e-${++n}`,
  });
  const events: { type: string; payload: unknown }[] = [];
  for (const type of EVENTS) {
    services.bus.on(type, (payload: AppEvents[typeof type]) => {
      events.push({ type, payload });
    });
  }
  const of = (type: string) => events.filter((e) => e.type === type).map((e) => e.payload);
  return { services, host, ctx, svc, journal, events, of };
}

function link(refId: string, label = "Piano", emoji = "🎹") {
  return { pluginId: "habits", refId, label, emoji };
}

describe("HabitsService", () => {
  describe("create and validation", () => {
    it("rejects a blank name", async () => {
      const { svc } = await setup();
      await expect(svc.create(input({ name: "   " }))).rejects.toBeInstanceOf(HabitInvalidError);
    });

    it("rejects names over 40 chars, non-emoji, bad targets, empty weekdays, bad times and future starts", async () => {
      const { svc } = await setup();
      const bad: Partial<HabitInput>[] = [
        { name: "x".repeat(41) },
        { emoji: "a" },
        { emoji: "🎹🎹" },
        { frequency: { kind: "weekly", target: 0 } },
        { frequency: { kind: "weekly", target: 7 } },
        { frequency: { kind: "weekdays", days: [] } },
        { reminderTimes: ["9:00"] },
        { reminderTimes: ["24:00"] },
        { startedOn: "2026-11-14" },
      ];
      for (const b of bad) {
        await expect(svc.create(input(b))).rejects.toBeInstanceOf(HabitInvalidError);
      }
      expect(await svc.list()).toEqual([]);
    });

    it("stores a trimmed habit and reads it back", async () => {
      const { svc } = await setup();
      const h = await svc.create(
        input({
          name: "  Piano ",
          frequency: { kind: "weekdays", days: [5, 1, 3] },
          reminderTimes: ["07:30", "21:05"],
          tinyVersion: " 5 minutes ",
          why: "  ",
        }),
      );
      expect(h.name).toBe("Piano");
      expect(h.tinyVersion).toBe("5 minutes");
      expect(h.why).toBeNull();
      const got = await svc.get(h.id);
      expect(got).toEqual(h);
      expect(got?.frequency).toEqual({ kind: "weekdays", days: [1, 3, 5] });
      expect(got?.reminderTimes).toEqual(["07:30", "21:05"]);
      expect(await svc.get("nope")).toBeNull();
    });

    it('create("Piano") emits habit.created once, after the row exists', async () => {
      const { host, svc, events } = await setup();
      const seen: unknown[] = [];
      host.contextFor("journal").bus.on("habit.created", async ({ habitId }) => {
        seen.push(await svc.get(habitId));
      });
      const h = await svc.create(input());
      expect(events).toEqual([{ type: "habit.created", payload: { habitId: h.id } }]);
      expect(seen).toEqual([h]);
    });
  });

  describe("list, archive and listeners", () => {
    it("lists active habits in creation order; archived only on request", async () => {
      const { svc } = await setup();
      const a = await svc.create(input({ name: "A" }));
      const b = await svc.create(input({ name: "B" }));
      await svc.setArchived(a.id, true);
      expect((await svc.list()).map((h) => h.id)).toEqual([b.id]);
      expect((await svc.list({ includeArchived: true })).map((h) => h.id)).toEqual([a.id, b.id]);
      expect((await svc.get(a.id))?.archivedAt).not.toBeNull();
      await svc.setArchived(a.id, false);
      expect((await svc.get(a.id))?.archivedAt).toBeNull();
    });

    it("notifies listeners after writes, including ones from the shared service", async () => {
      const { ctx, svc } = await setup();
      const listener = jest.fn();
      const off = svc.subscribe(listener);
      const h = await svc.create(input());
      await svc.check(h.id, TODAY);
      await getHabitsService(ctx).indexLink({ entryId: "e1", day: TODAY, links: [link(h.id)] });
      expect(listener).toHaveBeenCalledTimes(3);
      off();
      await svc.uncheck(h.id, TODAY);
      expect(listener).toHaveBeenCalledTimes(3);
    });

    it("getHabitsService returns one service per context", async () => {
      const { ctx } = await setup();
      expect(getHabitsService(ctx)).toBe(getHabitsService(ctx));
    });
  });

  describe("checks", () => {
    it("checking today twice adds once and emits habit.completed once", async () => {
      const { svc, of } = await setup();
      const h = await svc.create(input());
      const first = await svc.check(h.id, TODAY);
      expect(first).toEqual({ added: true, totalDays: 1, weekReached: false, previousCheckDay: null, pausedDaysBetween: 0 });
      const second = await svc.check(h.id, TODAY);
      expect(second.added).toBe(false);
      expect(second.totalDays).toBe(1);
      expect(of("habit.completed")).toEqual([{ habitId: h.id, day: TODAY }]);
      expect(await svc.doneOn(TODAY)).toEqual(new Set([h.id]));
    });

    it("rejects a check on tomorrow and on an unknown habit", async () => {
      const { svc, of } = await setup();
      const h = await svc.create(input());
      await expect(svc.check(h.id, "2026-11-14")).rejects.toBeInstanceOf(HabitInvalidError);
      await expect(svc.check("nope", TODAY)).rejects.toBeInstanceOf(HabitInvalidError);
      expect(await svc.totalDays(h.id)).toBe(0);
      expect(of("habit.completed")).toEqual([]);
    });

    it("checking a day before startedOn moves startedOn to that day", async () => {
      const { svc } = await setup();
      const h = await svc.create(input({ startedOn: "2026-11-10" }));
      await svc.check(h.id, "2026-10-20");
      expect((await svc.get(h.id))?.startedOn).toBe("2026-10-20");
      await svc.check(h.id, "2026-11-12");
      expect((await svc.get(h.id))?.startedOn).toBe("2026-10-20");
    });

    it("uncheck removes the check and emits habit.uncompleted only when there was one", async () => {
      const { svc, of } = await setup();
      const h = await svc.create(input());
      await svc.check(h.id, TODAY);
      await svc.uncheck(h.id, TODAY);
      await svc.uncheck(h.id, TODAY);
      expect(await svc.totalDays(h.id)).toBe(0);
      expect(of("habit.uncompleted")).toEqual([{ habitId: h.id, day: TODAY }]);
    });

    it("totalDays counts checks across weeks; checkDays and weekCount read ranges", async () => {
      const { svc } = await setup();
      const h = await svc.create(input());
      for (const d of ["2026-11-02", "2026-11-05", "2026-11-09", "2026-11-13"]) await svc.check(h.id, d);
      expect(await svc.totalDays(h.id)).toBe(4);
      expect(await svc.checkDays(h.id, "2026-11-04", "2026-11-09")).toEqual(["2026-11-05", "2026-11-09"]);
      expect(await svc.weekCount(h.id, "2026-11-15")).toBe(2);
      expect(await svc.weekCount(h.id, "2026-11-08")).toBe(2);
    });

    it("weekly(2): reaching the target records the week; unchecking below it removes the record", async () => {
      const { svc, of } = await setup();
      const h = await svc.create(input({ frequency: { kind: "weekly", target: 2 } }));
      const a = await svc.check(h.id, "2026-11-10");
      expect(a.weekReached).toBe(false);
      const b = await svc.check(h.id, TODAY);
      expect(b.weekReached).toBe(true);
      expect(of("habit.weeklyGoalReached")).toEqual([{ habitId: h.id, weekStart: "2026-11-09" }]);
      expect(await svc.weeksReached(h.id)).toBe(1);

      // A third check in a reached week records nothing new.
      const c = await svc.check(h.id, "2026-11-11");
      expect(c.weekReached).toBe(false);
      expect(of("habit.weeklyGoalReached")).toHaveLength(1);
      await svc.uncheck(h.id, "2026-11-11");
      expect(await svc.weeksReached(h.id)).toBe(1);

      await svc.uncheck(h.id, TODAY);
      expect(await svc.weeksReached(h.id)).toBe(0);

      await svc.update(h.id, input({ frequency: { kind: "weekly", target: 1 } }));
      expect(await svc.weeksReached(h.id)).toBe(0);
    });

    it("a later target edit never changes a recorded week", async () => {
      const { services, svc } = await setup();
      const h = await svc.create(input({ frequency: { kind: "weekly", target: 2 } }));
      await svc.check(h.id, "2026-11-10");
      await svc.check(h.id, "2026-11-11");
      await svc.update(h.id, input({ frequency: { kind: "weekly", target: 4 } }));
      expect(await services.db.all("SELECT week_start, target FROM habit_weeks_reached WHERE habit_id = ?", [h.id])).toEqual([
        { week_start: "2026-11-09", target: 2 },
      ]);
      await svc.check(h.id, "2026-11-12");
      await svc.uncheck(h.id, "2026-11-12");
      expect(await svc.weeksReached(h.id)).toBe(1);
      await svc.uncheck(h.id, "2026-11-11");
      expect(await svc.weeksReached(h.id)).toBe(0);
    });

    it("daily habits never record weeks", async () => {
      const { svc, of } = await setup();
      const h = await svc.create(input());
      for (const d of ["2026-11-09", "2026-11-10", "2026-11-11"]) await svc.check(h.id, d);
      expect(await svc.weeksReached(h.id)).toBe(0);
      expect(of("habit.weeklyGoalReached")).toEqual([]);
    });
  });

  describe("pauses", () => {
    it("merges overlapping pauses into one and keeps checks inside them", async () => {
      const { svc } = await setup();
      const h = await svc.create(input());
      await svc.check(h.id, "2026-11-04");
      await svc.addPause(h.id, "2026-11-03", "2026-11-05");
      await svc.addPause(h.id, "2026-11-05", "2026-11-07");
      const ps = await svc.pauses(h.id);
      expect(ps).toHaveLength(1);
      expect(ps[0]).toMatchObject({ habitId: h.id, from: "2026-11-03", until: "2026-11-07" });
      expect(await svc.checkDays(h.id, "2026-11-01", "2026-11-13")).toEqual(["2026-11-04"]);
    });

    it("keeps separate pauses apart, allows open ends and removes by id", async () => {
      const { svc } = await setup();
      const h = await svc.create(input());
      await svc.addPause(h.id, "2026-11-12", null);
      await svc.addPause(h.id, "2026-11-01", "2026-11-02");
      const ps = await svc.pauses(h.id);
      expect(ps.map((p) => [p.from, p.until])).toEqual([
        ["2026-11-01", "2026-11-02"],
        ["2026-11-12", null],
      ]);
      await svc.removePause(ps[1].id);
      expect((await svc.pauses(h.id)).map((p) => p.from)).toEqual(["2026-11-01"]);
    });

    it("rejects a pause that ends before it starts", async () => {
      const { svc } = await setup();
      const h = await svc.create(input());
      await expect(svc.addPause(h.id, "2026-11-05", "2026-11-04")).rejects.toBeInstanceOf(HabitInvalidError);
    });

    it("a check after a pause reports the previous check and the paused days between", async () => {
      const { svc } = await setup();
      const h = await svc.create(input({ startedOn: "2026-10-01" }));
      await svc.check(h.id, "2026-10-20");
      await svc.check(h.id, "2026-10-25");
      // Partly before the previous check, and one more range in the gap.
      await svc.addPause(h.id, "2026-10-24", "2026-10-30");
      await svc.addPause(h.id, "2026-11-08", "2026-11-09");
      const r = await svc.check(h.id, "2026-11-10");
      // Strictly between 10-25 and 11-10: 10-26..10-30 (5) and 11-08..11-09 (2).
      expect(r).toMatchObject({ added: true, totalDays: 3, previousCheckDay: "2026-10-25", pausedDaysBetween: 7 });
    });

    it("an open-ended pause counts up to the day before the check", async () => {
      const { svc } = await setup();
      const h = await svc.create(input());
      await svc.check(h.id, "2026-11-02");
      await svc.addPause(h.id, "2026-11-05", null);
      const r = await svc.check(h.id, "2026-11-10");
      expect(r).toMatchObject({ previousCheckDay: "2026-11-02", pausedDaysBetween: 5 });
    });
  });

  describe("update", () => {
    it("rejects a startedOn later than the earliest check", async () => {
      const { svc } = await setup();
      const h = await svc.create(input());
      await svc.check(h.id, "2026-11-05");
      await expect(svc.update(h.id, input({ startedOn: "2026-11-06" }))).rejects.toBeInstanceOf(HabitInvalidError);
      const u = await svc.update(h.id, input({ startedOn: "2026-11-05" }));
      expect(u.startedOn).toBe("2026-11-05");
    });

    it("emits entryLink.labelChanged only when the name or emoji changes", async () => {
      const { svc, of } = await setup();
      const h = await svc.create(input());
      await svc.update(h.id, input({ why: "calm" }));
      expect(of("entryLink.labelChanged")).toEqual([]);
      await svc.update(h.id, input({ emoji: "🎵" }));
      expect(of("entryLink.labelChanged")).toEqual([{ pluginId: "habits", refId: h.id, label: "Piano", emoji: "🎵" }]);
    });

    it("rejects an unknown id", async () => {
      const { svc } = await setup();
      await expect(svc.update("nope", input())).rejects.toBeInstanceOf(HabitInvalidError);
    });
  });

  describe("journal link index", () => {
    it("indexes an entry created through Journal with a habits link, and drops it when the entry goes", async () => {
      const { svc, journal } = await setup();
      const h = await svc.create(input());
      const e = await journal.create({
        day: "2026-11-12",
        typeId: "habits.win",
        fields: { habit: "Piano", note: "Played" },
        photoIds: [],
        links: [link(h.id)],
      });
      const linked = await svc.linkedEntries(h.id, "2026-11-01", TODAY);
      expect(linked).toEqual([{ day: "2026-11-12", entryId: e.id, createdAt: expect.any(Number) }]);
      expect(await svc.linkedEntries(h.id, TODAY, TODAY)).toEqual([]);
      // Receiving a link never adds a check.
      expect(await svc.totalDays(h.id)).toBe(0);

      await journal.remove(e.id);
      expect(await svc.linkedEntries(h.id, "2026-11-01", TODAY)).toEqual([]);
    });

    it("doesn't store links to habits that don't exist or to other plugins", async () => {
      const { services, svc, journal } = await setup();
      await journal.create({
        day: "2026-11-12",
        typeId: "habits.win",
        fields: { habit: "Ghost" },
        photoIds: [],
        links: [link("nope", "Ghost")],
      });
      await svc.indexLink({ entryId: "x", day: TODAY, links: [{ pluginId: "recovery", refId: "nope", label: "x", emoji: "x" }] });
      expect(await services.db.all("SELECT * FROM habit_entry_links")).toEqual([]);
    });

    it("renaming emits entryLink.labelChanged and Journal relabels the entry's chip", async () => {
      const { svc, journal, of } = await setup();
      const h = await svc.create(input());
      const e = await journal.create({ day: TODAY, typeId: "habits.win", fields: { habit: "Piano" }, photoIds: [], links: [link(h.id)] });
      await svc.update(h.id, input({ name: "Keys" }));
      expect(of("entryLink.labelChanged")).toEqual([{ pluginId: "habits", refId: h.id, label: "Keys", emoji: "🎹" }]);
      expect((await journal.get(e.id))?.links).toEqual([link(h.id, "Keys")]);
    });
  });

  describe("remove", () => {
    it("deletes the habit's rows in every Habits table and leaves the journal entry and its chip", async () => {
      const { services, svc, journal } = await setup();
      const h = await svc.create(input({ frequency: { kind: "weekly", target: 1 } }));
      const other = await svc.create(input({ name: "Walk" }));
      await svc.check(h.id, TODAY);
      await svc.check(other.id, TODAY);
      await svc.addPause(h.id, "2026-11-01", "2026-11-02");
      const e = await journal.create({ day: TODAY, typeId: "habits.win", fields: { habit: "Piano" }, photoIds: [], links: [link(h.id)] });
      expect(await svc.weeksReached(h.id)).toBe(1);

      await svc.remove(h.id);

      expect(await svc.get(h.id)).toBeNull();
      for (const table of ["habit_checks", "habit_pauses", "habit_weeks_reached", "habit_entry_links"]) {
        expect(await services.db.all(`SELECT * FROM ${table} WHERE habit_id = ?`, [h.id])).toEqual([]);
      }
      expect(await svc.totalDays(other.id)).toBe(1);
      expect((await journal.get(e.id))?.links).toEqual([link(h.id)]);
    });

    it("still reloads subscribers and resolves when forgetting the anniversaries fails", async () => {
      const { ctx, svc } = await setup();
      const h = await svc.create(input());
      const listener = jest.fn();
      svc.subscribe(listener);
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
      const del = jest.spyOn(ctx.settings, "delete").mockRejectedValueOnce(new Error("disk"));
      try {
        await expect(svc.remove(h.id)).resolves.toBeUndefined();
        expect(await svc.get(h.id)).toBeNull();
        expect(listener).toHaveBeenCalled();
      } finally {
        del.mockRestore();
        warn.mockRestore();
      }
    });

    it("forgets the habit's shown anniversaries and leaves other habits' alone", async () => {
      const { ctx, svc } = await setup();
      const h = await svc.create(input());
      const other = await svc.create(input({ name: "Walk" }));
      await ctx.settings.set(`anniv.${h.id}`, JSON.stringify(["1m"]));
      await ctx.settings.set(`anniv.${other.id}`, JSON.stringify(["3m"]));

      await svc.remove(h.id);

      expect(await ctx.settings.get(`anniv.${h.id}`)).toBeNull();
      expect(await ctx.settings.get(`anniv.${other.id}`)).toBe(JSON.stringify(["3m"]));
    });
  });
});
