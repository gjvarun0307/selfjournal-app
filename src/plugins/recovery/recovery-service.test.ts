jest.mock("expo-crypto", () => ({ randomUUID: () => "11111111-2222-3333-4444-555555555555" }));

import type { DayKey } from "@/core/days/days";
import type { AppEvents } from "@/core/events/types";
import { PluginHost } from "@/core/plugins/host";
import { createTestServices } from "@/core/test-services";
import { ALL_PLUGINS } from "@/plugins";

import { createRecoveryService, getRecoveryService, RecoveryInvalidError } from "./recovery-service";
import type { BehaviourInput, WinInput } from "./types";

const EVENTS = [
  "recovery.created",
  "recovery.cleanDay",
  "recovery.slip",
  "recovery.slipRemoved",
  "recovery.milestone",
  "entryLink.labelChanged",
  "journal.entryDeleted",
] as const;

let today: DayKey = "2026-12-01";

/** Moves both the injected day and the clock, so `activate`'s own service agrees with the test's. */
function setToday(day: DayKey) {
  today = day;
  const [y, m, d] = day.split("-").map(Number);
  jest.setSystemTime(new Date(y, m - 1, d, 12, 0));
}

beforeEach(() => {
  // Only Date is faked, so promises and the DB run normally.
  jest.useFakeTimers({
    doNotFake: [
      "hrtime", "nextTick", "performance", "queueMicrotask", "requestAnimationFrame", "cancelAnimationFrame",
      "requestIdleCallback", "cancelIdleCallback", "setImmediate", "clearImmediate", "setInterval",
      "clearInterval", "setTimeout", "clearTimeout",
    ],
  });
  setToday("2026-12-01");
});

afterEach(() => {
  jest.useRealTimers();
});

const money = (amount = 100, over: Partial<WinInput> = {}): WinInput => ({
  kind: "money",
  unit: "₹",
  object: "saved",
  per: "day",
  amount,
  ...over,
});

function input(over: Partial<BehaviourInput> = {}): BehaviourInput {
  return {
    name: "Alcohol",
    emoji: "🍷",
    startedOn: "2026-11-01",
    history: null,
    wins: [],
    ...over,
  };
}

async function setup() {
  const services = createTestServices();
  const host = new PluginHost(ALL_PLUGINS, services);
  await host.start();
  const ctx = host.contextFor("recovery");
  let n = 0;
  let t = 1000;
  // The clock follows `setToday` (archived windows are stored by the day of `archived_at`), a few ms apart per call.
  const svc = createRecoveryService(ctx, {
    now: () => Date.now() + (t += 10),
    randomId: () => `id-${++n}`,
    today: () => today,
  });
  // Let the catch-up `activate` started finish before anything else happens.
  await svc.catchUp();
  const events: { type: string; payload: unknown }[] = [];
  for (const type of EVENTS) {
    services.bus.on(type, (payload: AppEvents[typeof type]) => {
      events.push({ type, payload });
    });
  }
  const of = (type: string) => events.filter((e) => e.type === type).map((e) => e.payload);
  const cleanDays = () => (of("recovery.cleanDay") as { day: DayKey }[]).map((p) => p.day);
  const clear = () => events.splice(0);
  return { services, host, ctx, svc, events, of, cleanDays, clear };
}

describe("RecoveryService", () => {
  describe("create and validation", () => {
    it("rejects a long or blank name, a bad emoji, a future start, 4 wins and amounts that aren't positive", async () => {
      const { svc, events } = await setup();
      const bad: Partial<BehaviourInput>[] = [
        { name: "x".repeat(41) },
        { name: "   " },
        { emoji: "a" },
        { emoji: "🍷🍷" },
        { startedOn: "2026-12-02" },
        { startedOn: "Nov 1" },
        { wins: [money(), money(), money(), money()] },
        { wins: [money(0)] },
        { wins: [money(-5)] },
        { wins: [money(Number.NaN)] },
        { wins: [money(1, { kind: "weight" as never })] },
        { wins: [money(1, { per: "month" as never })] },
        { wins: [money(1, { kind: "time", unit: "seconds" })] },
        { history: { kind: "length", years: -1, months: 0 } },
        { history: { kind: "length", years: 1, months: 12 } },
      ];
      for (const b of bad) {
        await expect(svc.create(input(b))).rejects.toBeInstanceOf(RecoveryInvalidError);
      }
      expect(await svc.list()).toEqual([]);
      expect(events).toEqual([]);
    });

    it("accepts a 40-char name and 3 wins, stores a trimmed behaviour and reads it back", async () => {
      const { svc } = await setup();
      const b = await svc.create(
        input({
          name: `  ${"x".repeat(40)} `,
          history: { kind: "length", years: 10, months: 2 },
          wins: [money(120), money(1.5, { kind: "time", unit: "hours", object: "of time back" }), money(10, { kind: "count", unit: " nails ", object: " not bitten ", per: "week" })],
        }),
      );
      expect(b).toMatchObject({
        name: "x".repeat(40),
        startedOn: "2026-11-01",
        createdOn: "2026-12-01",
        cleanEmittedThrough: null,
        archivedAt: null,
        history: { kind: "length", years: 10, months: 2 },
      });
      expect(b.wins.map((w) => [w.position, w.kind, w.unit, w.object, w.per, w.rates])).toEqual([
        [0, "money", "₹", "saved", "day", [{ effectiveFrom: null, amount: 120 }]],
        [1, "time", "hours", "of time back", "day", [{ effectiveFrom: null, amount: 1.5 }]],
        [2, "count", "nails", "not bitten", "week", [{ effectiveFrom: null, amount: 10 }]],
      ]);
      expect(await svc.get(b.id)).toEqual(b);
      expect(await svc.get("nope")).toBeNull();
    });

    it("stores 'as long as I can remember' and no history", async () => {
      const { svc } = await setup();
      const always = await svc.create(input({ history: { kind: "always" } }));
      const none = await svc.create(input({ name: "Sugar", history: null }));
      expect((await svc.get(always.id))?.history).toEqual({ kind: "always" });
      expect((await svc.get(none.id))?.history).toBeNull();
    });

    it("emits recovery.created after the row exists", async () => {
      const { host, svc, events } = await setup();
      const seen: unknown[] = [];
      host.contextFor("journal").bus.on("recovery.created", async ({ behaviourId }) => {
        seen.push(await svc.get(behaviourId));
      });
      const b = await svc.create(input({ wins: [money()] }));
      expect(events).toEqual([{ type: "recovery.created", payload: { behaviourId: b.id } }]);
      expect(seen).toEqual([b]);
    });
  });

  describe("list, archive and listeners", () => {
    it("lists active behaviours in creation order; archived only on request", async () => {
      const { svc } = await setup();
      const a = await svc.create(input());
      const b = await svc.create(input({ name: "Sugar" }));
      await svc.setArchived(a.id, true);
      expect((await svc.list()).map((x) => x.id)).toEqual([b.id]);
      expect((await svc.list({ includeArchived: true })).map((x) => x.id)).toEqual([a.id, b.id]);
      expect((await svc.get(a.id))?.archivedAt).toEqual(expect.any(Number));
    });

    it("unarchiving moves the emitted-through day to yesterday", async () => {
      const { svc } = await setup();
      const b = await svc.create(input());
      await svc.setArchived(b.id, true);
      setToday("2026-12-05");
      await svc.setArchived(b.id, false);
      expect(await svc.get(b.id)).toMatchObject({ archivedAt: null, cleanEmittedThrough: "2026-12-04" });
    });

    it("notifies listeners after writes, including ones from the shared service, and after markOpened", async () => {
      const { ctx, svc } = await setup();
      const listener = jest.fn();
      const off = svc.subscribe(listener);
      const b = await getRecoveryService(ctx).create(input());
      expect(listener).toHaveBeenCalledTimes(1);
      await svc.logSlip(b.id, "2026-11-20");
      await svc.markOpened(today);
      expect(listener).toHaveBeenCalledTimes(3);
      off();
      await svc.setArchived(b.id, true);
      expect(listener).toHaveBeenCalledTimes(3);
    });

    it("getRecoveryService returns one service per context", async () => {
      const { host } = await setup();
      const ctx = host.contextFor("recovery");
      expect(getRecoveryService(ctx)).toBe(getRecoveryService(ctx));
    });
  });

  describe("update and win rates", () => {
    it("updating the amount twice today keeps one rate for today (the last) and leaves earlier days alone", async () => {
      const { svc } = await setup();
      setToday("2026-11-20");
      const b = await svc.create(input({ wins: [money(100)] }));
      const winId = b.wins[0].id;
      setToday("2026-12-01");
      // Nov 1 .. Dec 1 at 100 a day.
      expect(await svc.totals((await svc.get(b.id))!)).toEqual([{ winId, total: 3100 }]);

      await svc.update(b.id, input({ wins: [{ ...money(150), id: winId }] }));
      const after = await svc.update(b.id, input({ wins: [{ ...money(200), id: winId }] }));

      expect(after.wins[0].rates).toEqual([
        { effectiveFrom: null, amount: 100 },
        { effectiveFrom: "2026-12-01", amount: 200 },
      ]);
      expect((await svc.get(b.id))?.wins[0].rates).toEqual(after.wins[0].rates);
      // Nov 1 .. Nov 30 still at 100, today at 200.
      expect(await svc.totals(after)).toEqual([{ winId, total: 3200 }]);
    });

    it("an unchanged amount adds no rate; a new win starts from the start date; a missing win goes with its rates", async () => {
      const { services, svc } = await setup();
      const b = await svc.create(input({ wins: [money(100), money(5, { kind: "count", unit: "drinks", object: "skipped" })] }));
      const [keep, drop] = b.wins;
      const after = await svc.update(
        b.id,
        input({ wins: [{ ...money(100), id: keep.id, object: "kept" }, money(2, { kind: "time", unit: "hours", object: "back" })] }),
      );
      expect(after.wins.map((w) => [w.id, w.position, w.object, w.rates])).toEqual([
        [keep.id, 0, "kept", [{ effectiveFrom: null, amount: 100 }]],
        [expect.any(String), 1, "back", [{ effectiveFrom: null, amount: 2 }]],
      ]);
      expect(await svc.get(b.id)).toEqual(after);
      expect(await services.db.all("SELECT * FROM recovery_wins WHERE id = ?", [drop.id])).toEqual([]);
      expect(await services.db.all("SELECT * FROM recovery_win_rates WHERE win_id = ?", [drop.id])).toEqual([]);
    });

    it("rejects an unknown behaviour, a win id from elsewhere and the same rules as create", async () => {
      const { svc } = await setup();
      const a = await svc.create(input({ wins: [money()] }));
      const b = await svc.create(input({ name: "Sugar" }));
      await expect(svc.update("nope", input())).rejects.toBeInstanceOf(RecoveryInvalidError);
      await expect(svc.update(b.id, input({ wins: [{ ...money(), id: a.wins[0].id }] }))).rejects.toBeInstanceOf(
        RecoveryInvalidError,
      );
      await expect(svc.update(b.id, input({ startedOn: "2026-12-02" }))).rejects.toBeInstanceOf(RecoveryInvalidError);
    });

    it("moving the start date later keeps an earlier slip but leaves it out of totals; moving back counts it again", async () => {
      const { svc } = await setup();
      const b = await svc.create(input({ wins: [money(100)] }));
      await svc.logSlip(b.id, "2026-11-05");

      const later = await svc.update(b.id, input({ startedOn: "2026-11-10", wins: [{ ...money(100), id: b.wins[0].id }] }));
      expect(await svc.slips(b.id)).toEqual(["2026-11-05"]);
      // Nov 10 .. Dec 1 = 22 days, no slip inside.
      expect((await svc.totals(later))[0].total).toBe(2200);

      const back = await svc.update(b.id, input({ startedOn: "2026-11-01", wins: [{ ...money(100), id: b.wins[0].id }] }));
      // Nov 1 .. Dec 1 = 31 days, one of them a slip.
      expect((await svc.totals(back))[0].total).toBe(3000);
    });

    it("emits entryLink.labelChanged only when the name or emoji changes", async () => {
      const { svc, of } = await setup();
      const b = await svc.create(input());
      await svc.update(b.id, input({ startedOn: "2026-11-02" }));
      expect(of("entryLink.labelChanged")).toEqual([]);
      await svc.update(b.id, input({ name: "Wine" }));
      await svc.update(b.id, input({ name: "Wine", emoji: "🥂" }));
      expect(of("entryLink.labelChanged")).toEqual([
        { pluginId: "recovery", refId: b.id, label: "Wine", emoji: "🍷" },
        { pluginId: "recovery", refId: b.id, label: "Wine", emoji: "🥂" },
      ]);
    });
  });

  describe("slips", () => {
    it("logging the same day twice adds once and emits recovery.slip once", async () => {
      const { svc, of } = await setup();
      const b = await svc.create(input());
      expect(await svc.logSlip(b.id, "2026-11-20")).toEqual({ added: true });
      expect(await svc.logSlip(b.id, "2026-11-20")).toEqual({ added: false });
      expect(of("recovery.slip")).toEqual([{ behaviourId: b.id, day: "2026-11-20" }]);
    });

    it("rejects a future day, a day before the start and an unknown behaviour", async () => {
      const { svc, events } = await setup();
      const b = await svc.create(input());
      events.splice(0);
      await expect(svc.logSlip(b.id, "2026-12-02")).rejects.toBeInstanceOf(RecoveryInvalidError);
      await expect(svc.logSlip(b.id, "2026-10-31")).rejects.toBeInstanceOf(RecoveryInvalidError);
      await expect(svc.logSlip("nope", "2026-11-20")).rejects.toBeInstanceOf(RecoveryInvalidError);
      expect(await svc.slips(b.id)).toEqual([]);
      expect(events).toEqual([]);
    });

    it("lists slips newest first and takes a day's worth off every win", async () => {
      const { svc } = await setup();
      const b = await svc.create(input({ wins: [money(100), money(70, { per: "week" })] }));
      await svc.logSlip(b.id, "2026-11-03");
      await svc.logSlip(b.id, today);
      await svc.logSlip(b.id, "2026-11-20");
      expect(await svc.slips(b.id)).toEqual([today, "2026-11-20", "2026-11-03"]);
      expect((await svc.totals(b)).map((t) => t.total)).toEqual([2800, 280]);
    });

    it("removing a slip on a processed day emits slipRemoved, then cleanDay for that day", async () => {
      const { svc, events, clear } = await setup();
      setToday("2026-11-20");
      const b = await svc.create(input());
      setToday("2026-12-01");
      await svc.logSlip(b.id, "2026-11-25");
      await svc.catchUp();
      clear();

      await svc.removeSlip(b.id, "2026-11-25");
      expect(events).toEqual([
        { type: "recovery.slipRemoved", payload: { behaviourId: b.id, day: "2026-11-25" } },
        { type: "recovery.cleanDay", payload: { behaviourId: b.id, day: "2026-11-25" } },
      ]);
      expect(await svc.slips(b.id)).toEqual([]);
    });

    it("a slip on the last finished day is processed too: removing it emits cleanDay for that day", async () => {
      const { svc, events, clear } = await setup();
      setToday("2026-11-20");
      const b = await svc.create(input());
      setToday("2026-12-01");
      await svc.logSlip(b.id, "2026-11-29");
      await svc.logSlip(b.id, "2026-11-30");
      await svc.catchUp();
      expect((await svc.get(b.id))?.cleanEmittedThrough).toBe("2026-11-30");
      clear();

      await svc.removeSlip(b.id, "2026-11-30");
      expect(events).toEqual([
        { type: "recovery.slipRemoved", payload: { behaviourId: b.id, day: "2026-11-30" } },
        { type: "recovery.cleanDay", payload: { behaviourId: b.id, day: "2026-11-30" } },
      ]);
    });

    it("removing a slip on a day inside a past or current archived window emits no cleanDay", async () => {
      const { svc, events, clear } = await setup();
      setToday("2026-11-01");
      const b = await svc.create(input());
      setToday("2026-11-10");
      await svc.setArchived(b.id, true);
      // While archived: an already processed day.
      await svc.logSlip(b.id, "2026-11-05");
      clear();
      await svc.removeSlip(b.id, "2026-11-05");
      expect(events).toEqual([{ type: "recovery.slipRemoved", payload: { behaviourId: b.id, day: "2026-11-05" } }]);

      setToday("2026-11-20");
      await svc.setArchived(b.id, false);
      expect((await svc.get(b.id))?.cleanEmittedThrough).toBe("2026-11-19");
      await svc.logSlip(b.id, "2026-11-15");
      clear();
      await svc.removeSlip(b.id, "2026-11-15");
      expect(events).toEqual([{ type: "recovery.slipRemoved", payload: { behaviourId: b.id, day: "2026-11-15" } }]);

      // A processed day before the window still gets its clean day back.
      await svc.logSlip(b.id, "2026-11-05");
      clear();
      await svc.removeSlip(b.id, "2026-11-05");
      expect(events.map((e) => e.type)).toEqual(["recovery.slipRemoved", "recovery.cleanDay"]);
    });

    it("removing a slip on a day not yet processed, or one that isn't logged, emits no cleanDay", async () => {
      const { svc, events, clear } = await setup();
      const b = await svc.create(input());
      await svc.logSlip(b.id, today);
      // Before the behaviour was added: history, never a clean-day event.
      await svc.logSlip(b.id, "2026-11-15");
      clear();
      await svc.removeSlip(b.id, today);
      await svc.removeSlip(b.id, "2026-11-15");
      await svc.removeSlip(b.id, "2026-11-16");
      expect(events).toEqual([
        { type: "recovery.slipRemoved", payload: { behaviourId: b.id, day: today } },
        { type: "recovery.slipRemoved", payload: { behaviourId: b.id, day: "2026-11-15" } },
      ]);
    });
  });

  describe("clean-day catch-up", () => {
    it("emits every owed day once, in order, then nothing; skips archived days; catches up after Recovery was off", async () => {
      const { host, svc, cleanDays, clear } = await setup();
      setToday("2025-10-27");
      const b = await svc.create(input({ startedOn: "2025-10-27" }));
      setToday("2026-12-01");

      await svc.catchUp();
      const days = cleanDays();
      expect(days).toHaveLength(400);
      expect(days[0]).toBe("2025-10-27");
      expect(days.at(-1)).toBe("2026-11-30");
      expect(new Set(days).size).toBe(400);
      expect([...days].sort()).toEqual(days);
      expect((await svc.get(b.id))?.cleanEmittedThrough).toBe("2026-11-30");

      clear();
      await svc.catchUp();
      expect(cleanDays()).toEqual([]);

      setToday("2026-12-03");
      // Archiving catches up first: the days owed until then are still emitted.
      await svc.setArchived(b.id, true);
      expect(cleanDays()).toEqual(["2026-12-01", "2026-12-02"]);
      clear();
      await svc.catchUp();
      expect(cleanDays()).toEqual([]);
      setToday("2026-12-05");
      await svc.setArchived(b.id, false);
      setToday("2026-12-06");
      await svc.catchUp();
      expect(cleanDays()).toEqual(["2026-12-05"]);

      clear();
      await host.setEnabled("recovery", false);
      setToday("2026-12-09");
      await host.setEnabled("recovery", true);
      // activate's own catch-up runs first; this one waits for it and finds nothing left.
      await svc.catchUp();
      expect(cleanDays()).toEqual(["2026-12-06", "2026-12-07", "2026-12-08"]);
    });

    it("starts at the day the behaviour was added, skips slips and never runs twice at once", async () => {
      const { svc, of, cleanDays } = await setup();
      const b = await svc.create(input({ startedOn: "2026-10-01" }));
      setToday("2026-12-04");
      await svc.logSlip(b.id, "2026-12-02");
      await Promise.all([svc.catchUp(), svc.catchUp()]);
      expect(cleanDays()).toEqual(["2026-12-01", "2026-12-03"]);
      expect(of("recovery.cleanDay")[0]).toEqual({ behaviourId: b.id, day: "2026-12-01" });
    });

    it("archiving emits the days owed since the last catch-up first", async () => {
      const { svc, cleanDays, clear } = await setup();
      setToday("2026-11-20");
      const b = await svc.create(input());
      setToday("2026-11-25");
      await svc.catchUp();
      setToday("2026-12-01");
      clear();
      await svc.setArchived(b.id, true);
      expect(cleanDays()).toEqual(["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"]);
      expect(await svc.get(b.id)).toMatchObject({ archivedAt: expect.any(Number), cleanEmittedThrough: "2026-11-30" });
    });

    it("a slip logged while a 400-day catch-up is running waits for it, so no clean day follows the slip", async () => {
      const { services, svc, events, clear } = await setup();
      setToday("2025-10-27");
      const b = await svc.create(input({ startedOn: "2025-10-27" }));
      setToday("2026-12-01");
      clear();
      let slip: Promise<unknown> | null = null;
      // Started from the first clean day, while the catch-up is still emitting.
      const off = services.bus.on("recovery.cleanDay", () => {
        slip ??= svc.logSlip(b.id, "2026-11-30");
      });
      await svc.catchUp();
      off();
      await slip;
      const onThatDay = events.filter((e) => (e.payload as { day?: DayKey }).day === "2026-11-30").map((e) => e.type);
      expect(onThatDay).toEqual(["recovery.cleanDay", "recovery.slip"]);
    });

    it("emits nothing for a behaviour added today", async () => {
      const { svc, cleanDays } = await setup();
      await svc.create(input({ startedOn: today }));
      await svc.catchUp();
      expect(cleanDays()).toEqual([]);
    });
  });

  describe("milestones", () => {
    it("a behaviour added on its start date emits 7 days once, when reached", async () => {
      const { svc, of } = await setup();
      const b = await svc.create(input({ startedOn: today }));
      setToday("2026-12-06");
      await svc.catchUp();
      expect(of("recovery.milestone")).toEqual([]);
      setToday("2026-12-07");
      await svc.catchUp();
      await svc.catchUp();
      expect(of("recovery.milestone")).toEqual([{ behaviourId: b.id, days: 7 }]);
    });

    it("a backdated behaviour emits no milestones from before it was added, only later ones", async () => {
      const { svc, of } = await setup();
      const b = await svc.create(input({ startedOn: "2025-11-20" }));
      await svc.catchUp();
      expect(of("recovery.milestone")).toEqual([]);
      setToday("2027-11-20");
      await svc.catchUp();
      expect(of("recovery.milestone")).toEqual([{ behaviourId: b.id, days: 731 }]);
    });

    it("archived behaviours emit no milestones", async () => {
      const { svc, of } = await setup();
      const b = await svc.create(input({ startedOn: today }));
      await svc.setArchived(b.id, true);
      setToday("2026-12-08");
      await svc.catchUp();
      expect(of("recovery.milestone")).toEqual([]);
    });

    it("remembers shown milestones per behaviour", async () => {
      const { svc } = await setup();
      const a = await svc.create(input());
      const b = await svc.create(input({ name: "Sugar" }));
      expect(await svc.shownMilestones(a.id)).toEqual(new Set());
      await svc.markMilestoneShown(a.id, "7d");
      await svc.markMilestoneShown(a.id, "30d");
      await svc.markMilestoneShown(a.id, "7d");
      expect(await svc.shownMilestones(a.id)).toEqual(new Set(["7d", "30d"]));
      expect(await svc.shownMilestones(b.id)).toEqual(new Set());
    });
  });

  describe("opened day", () => {
    it("stores the last day Recovery was opened", async () => {
      const { svc } = await setup();
      expect(await svc.lastOpened()).toBeNull();
      await svc.markOpened("2026-12-01");
      expect(await svc.lastOpened()).toBe("2026-12-01");
    });
  });

  describe("journal link index", () => {
    const link = (refId: string, pluginId = "recovery") => ({ pluginId, refId, label: "Alcohol", emoji: "🍷" });

    it("indexes an entry with a recovery link, newest first, and drops it when the entry is deleted", async () => {
      const { services, svc } = await setup();
      const b = await svc.create(input());
      await services.bus.emit("journal.entryCreated", { entryId: "e-1", typeId: "recovery.note", day: "2026-11-20", links: [link(b.id)] });
      await services.bus.emit("journal.entryCreated", { entryId: "e-2", typeId: "recovery.slip", day: today, links: [link(b.id)] });
      await services.bus.emit("journal.entryCreated", { entryId: "e-3", typeId: "recovery.note", day: "2026-11-25", links: [link(b.id)] });
      expect(await svc.linkedEntries(b.id)).toEqual([
        { entryId: "e-2", typeId: "recovery.slip", day: today, createdAt: expect.any(Number) },
        { entryId: "e-3", typeId: "recovery.note", day: "2026-11-25", createdAt: expect.any(Number) },
        { entryId: "e-1", typeId: "recovery.note", day: "2026-11-20", createdAt: expect.any(Number) },
      ]);

      await services.bus.emit("journal.entryDeleted", { entryId: "e-2", day: today, links: [link(b.id)] });
      expect((await svc.linkedEntries(b.id)).map((e) => e.entryId)).toEqual(["e-3", "e-1"]);
    });

    it("stores the entry's type, or null when none is given", async () => {
      const { services, svc } = await setup();
      const b = await svc.create(input());
      await services.bus.emit("journal.entryCreated", { entryId: "e-1", typeId: "habits.win", day: today, links: [link(b.id)] });
      await svc.indexLink({ entryId: "e-2", day: "2026-11-20", links: [link(b.id)] });
      expect((await svc.linkedEntries(b.id)).map((e) => [e.entryId, e.typeId])).toEqual([
        ["e-1", "habits.win"],
        ["e-2", null],
      ]);
    });

    it("stores only the first link to an existing behaviour and ignores other plugins' links", async () => {
      const { services, svc } = await setup();
      const b = await svc.create(input());
      const c = await svc.create(input({ name: "Sugar" }));
      await svc.indexLink({ entryId: "x", day: today, links: [link("h-1", "habits"), link("nope"), link(c.id), link(b.id)] });
      await svc.indexLink({ entryId: "y", day: today, links: [link(b.id, "habits")] });
      expect(await services.db.all("SELECT entry_id, behaviour_id, day FROM recovery_entry_links")).toEqual([
        { entry_id: "x", behaviour_id: c.id, day: today },
      ]);
    });
  });

  describe("remove", () => {
    it("deletes the behaviour's rows and settings, leaves others alone and never touches journal entries", async () => {
      const { services, ctx, svc, of } = await setup();
      const wins = [money(), money(3, { kind: "count", unit: "drinks", object: "skipped" })];
      const b = await svc.create(input({ startedOn: today, wins }));
      const other = await svc.create(input({ name: "Sugar", startedOn: today, wins: [money()] }));
      setToday("2026-12-08");
      for (const x of [b, other]) {
        await svc.logSlip(x.id, "2026-12-03");
        await svc.indexLink({ entryId: `e-${x.id}`, day: today, links: [{ pluginId: "recovery", refId: x.id, label: x.name, emoji: x.emoji }] });
        await svc.markMilestoneShown(x.id, "7d");
      }
      // 7 days fell on Dec 7, after both were added.
      await svc.catchUp();
      expect(await ctx.settings.get(`ms.emitted.${b.id}`)).toBe(JSON.stringify(["7d"]));

      await svc.remove(b.id);

      expect(await svc.get(b.id)).toBeNull();
      const winIds = b.wins.map((w) => w.id);
      expect(await services.db.all(`SELECT * FROM recovery_win_rates WHERE win_id IN (?, ?)`, winIds)).toEqual([]);
      for (const table of ["recovery_wins", "recovery_slips", "recovery_entry_links"]) {
        expect(await services.db.all(`SELECT * FROM ${table} WHERE behaviour_id = ?`, [b.id])).toEqual([]);
      }
      expect(await ctx.settings.get(`ms.emitted.${b.id}`)).toBeNull();
      expect(await ctx.settings.get(`ms.shown.${b.id}`)).toBeNull();

      const kept = (await svc.get(other.id))!;
      expect(kept.wins).toHaveLength(1);
      expect(await svc.slips(other.id)).toEqual(["2026-12-03"]);
      expect(await ctx.settings.get(`ms.emitted.${other.id}`)).toBe(JSON.stringify(["7d"]));
      expect(await svc.linkedEntries(other.id)).toHaveLength(1);
      expect(await svc.shownMilestones(other.id)).toEqual(new Set(["7d"]));
      expect(of("journal.entryDeleted")).toEqual([]);
    });

    it("still reloads subscribers and resolves when forgetting the settings fails", async () => {
      const { ctx, svc } = await setup();
      const b = await svc.create(input());
      const listener = jest.fn();
      svc.subscribe(listener);
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
      const setMany = jest.spyOn(ctx.settings, "setMany").mockRejectedValueOnce(new Error("disk"));
      try {
        await expect(svc.remove(b.id)).resolves.toBeUndefined();
        expect(await svc.get(b.id)).toBeNull();
        expect(listener).toHaveBeenCalled();
      } finally {
        setMany.mockRestore();
        warn.mockRestore();
      }
    });
  });
});
