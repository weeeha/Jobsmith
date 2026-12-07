import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { seedProfile } from "../helpers/profile";
import { seedCreditsFor } from "../helpers/ledger";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createFakeDriver } from "@/lib/ai/fake";
import type { FitDeps } from "@/lib/fit/deps";
import { dbMeter, freeMeter, type Meter } from "@/lib/credits/meter";
import { scoreItem, scoreEligibleItems } from "@/lib/feed/score";
import { scoringStep } from "@/lib/feed/steps";
import { parseStoredFit } from "@/lib/fit/stored";
import { HOME_LIMITS, FULL_LIMITS, type ScheduleDeps } from "@/lib/feed/schedule";
import type { Db } from "@/lib/db/client";

const NOW = new Date("2026-12-01T15:00:00Z");
const BODY = "About the job\nWe build tools for warehouse teams.";

async function setup(opts: { cap?: number; profile?: boolean } = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `score-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  if (opts.profile !== false) await seedProfile(s);
  if (opts.cap !== undefined) await s.profile.upsert({ feed: { scoresPerDay: opts.cap } });
  const source = await seedFeedSource(s);
  return { db, close, s, source };
}
const item = (s: Scoped, sourceId: string, over: Parameters<typeof seedFeedItem>[2] = {}) =>
  seedFeedItem(s, sourceId, { postingMd: BODY, ...over });
const scoreCalls = (driver: ReturnType<typeof createFakeDriver>) => driver.calls.filter((c) => c.task === "score_fit").length;
const deps = (ai: ReturnType<typeof createFakeDriver> | null, meter?: Meter): FitDeps => ({ ai, now: () => NOW, meter });
const get = async (s: Scoped, id: string) => (await s.feedItem.getById(id))!;

describe("scoreItem eligibility", () => {
  it("scores a primary new item with a body that passes the filters and stores the result", async () => {
    const { s, source, db, close } = await setup();
    try {
      const row = await item(s, source.id);
      const ai = createFakeDriver();
      const result = await scoreItem(s, row.id, deps(ai), { now: NOW, force: false, db });
      expect(result).toEqual({ status: "done", reason: null });
      expect(scoreCalls(ai)).toBe(1);
      const after = await get(s, row.id);
      expect(after).toMatchObject({ fitStatus: "done", fitScore: 64 });
      expect(parseStoredFit(after.fit)).toMatchObject({ score: 64 });
    } finally {
      await close();
    }
  });

  it.each([
    ["ai_off", async () => ({ ai: null, over: {} })],
    ["no_body", async () => ({ ai: createFakeDriver(), over: { postingMd: null } })],
    ["misses_filters", async () => ({ ai: createFakeDriver(), over: { filterPass: false, filterFailed: ["title"] } })],
    ["not_primary", async () => ({ ai: createFakeDriver(), over: { dupe: true } })],
    ["wrong_state", async () => ({ ai: createFakeDriver(), over: { state: "saved" as const } })],
  ] as const)("is not_eligible with %s and makes no call", async (reason, build) => {
    const { s, source, db, close } = await setup();
    try {
      const { ai, over } = await build();
      const base = await item(s, source.id);
      const { dupe, ...fields } = over as { dupe?: boolean } & Record<string, unknown>;
      const row = dupe ? await item(s, source.id, { duplicateOfId: base.id }) : await item(s, source.id, fields);
      const result = await scoreItem(s, row.id, deps(ai), { now: NOW, force: false, db });
      expect(result).toEqual({ status: "not_eligible", reason });
      if (ai) expect(scoreCalls(ai)).toBe(0);
    } finally {
      await close();
    }
  });

  it("is not_eligible with no_resume, and force scores an item that misses the filters", async () => {
    const a = await setup({ profile: false });
    try {
      await a.s.profile.upsert({ resumeMd: null });
      const row = await item(a.s, a.source.id);
      expect(await scoreItem(a.s, row.id, deps(createFakeDriver()), { now: NOW, force: false, db: a.db })).toEqual({
        status: "not_eligible",
        reason: "no_resume",
      });
    } finally {
      await a.close();
    }
    const b = await setup();
    try {
      const row = await item(b.s, b.source.id, { filterPass: false, filterFailed: ["location"] });
      const ai = createFakeDriver();
      const result = await scoreItem(b.s, row.id, deps(ai), { now: NOW, force: true, db: b.db });
      expect(result.status).toBe("done");
      expect(scoreCalls(ai)).toBe(1);
      expect((await b.s.profile.feedScoreUsage()).count).toBe(1);
    } finally {
      await b.close();
    }
  });

  it("another user's item is not eligible", async () => {
    const { s, source, db, close } = await setup();
    try {
      const other = scoped(db, (await createTestUser(db, "other-score@example.com")).id);
      const row = await item(s, source.id);
      expect((await scoreItem(other, row.id, deps(createFakeDriver()), { now: NOW, force: false, db })).status).toBe("not_eligible");
    } finally {
      await close();
    }
  });
});

describe("the daily cap", () => {
  it("a cap of 2 over 5 passing roles makes exactly 2 model calls", async () => {
    const { s, source, db, close } = await setup({ cap: 2 });
    try {
      const rows = [];
      for (let n = 0; n < 5; n++) rows.push(await item(s, source.id, { firstSeenAt: new Date(NOW.getTime() - n * 60_000) }));
      const ai = createFakeDriver();
      const totals = await scoreEligibleItems(s, deps(ai), { now: NOW, limit: 50, db });
      expect(scoreCalls(ai)).toBe(2);
      expect(totals).toMatchObject({ reserved: 2, refused: 1, done: 2 });
      const states = await Promise.all(rows.map(async (r) => (await get(s, r.id)).fitStatus));
      expect(states.filter((x) => x === "done")).toHaveLength(2);
      expect(states.filter((x) => x === "capped")).toHaveLength(3);
      // The newest two were scored.
      expect(states.slice(0, 2)).toEqual(["done", "done"]);
    } finally {
      await close();
    }
  });

  // The result must depend only on the injected `now`, never on the wall clock the test runs on.
  afterEach(() => vi.useRealTimers());
  it.each([
    ["the real clock", null],
    ["a system clock days after NOW", "2026-12-05T09:00:00Z"],
    ["a system clock days before NOW", "2026-11-20T09:00:00Z"],
  ])("a capped item is offered again the next local day while under 7 days old, not after (%s)", async (_label, systemTime) => {
    if (systemTime) vi.useFakeTimers({ toFake: ["Date"], now: new Date(systemTime) });
    const { s, source, db, close } = await setup({ cap: 1 });
    try {
      const a = await item(s, source.id, { firstSeenAt: NOW });
      const b = await item(s, source.id, { firstSeenAt: new Date(NOW.getTime() - 1000) });
      const ai = createFakeDriver();
      await scoreEligibleItems(s, deps(ai), { now: NOW, limit: 10, db });
      expect((await get(s, a.id)).fitStatus).toBe("done");
      expect((await get(s, b.id)).fitStatus).toBe("capped");
      // The same day: not offered again.
      await scoreEligibleItems(s, deps(ai), { now: new Date(NOW.getTime() + 3_600_000), limit: 10, db });
      expect(scoreCalls(ai)).toBe(1);
      // Next day: offered again and scored.
      const tomorrow = new Date(NOW.getTime() + 24 * 3_600_000);
      await scoreEligibleItems(s, deps(ai), { now: tomorrow, limit: 10, db });
      expect((await get(s, b.id)).fitStatus).toBe("done");
      // A capped item older than 7 days is not offered.
      const c = await item(s, source.id, { firstSeenAt: new Date(NOW.getTime() - 8 * 86_400_000), fitStatus: "capped" });
      await scoreEligibleItems(s, deps(ai), { now: new Date(NOW.getTime() + 48 * 3_600_000), limit: 10, db });
      expect((await get(s, c.id)).fitStatus).toBe("capped");
    } finally {
      await close();
    }
  });

  // These two run on a clock far from the real one, so only the stamps the code writes can decide.
  it("a capped item a scan saw again is still offered the next local day", async () => {
    const day1 = new Date("2031-03-10T15:00:00Z");
    const day2 = new Date(day1.getTime() + 24 * 3_600_000);
    const { s, source, db, close } = await setup({ cap: 1 });
    try {
      const a = await item(s, source.id, { firstSeenAt: day1 });
      const b = await item(s, source.id, { firstSeenAt: new Date(day1.getTime() - 1000) });
      const ai = createFakeDriver();
      await scoreEligibleItems(s, deps(ai), { now: day1, limit: 10, db });
      expect((await get(s, a.id)).fitStatus).toBe("done");
      expect((await get(s, b.id)).fitStatus).toBe("capped");
      // The next day's pass scans first (an unchanged listing marks every item seen), then scores.
      await s.feedItem.touchSeen(source.id, day2);
      await scoreEligibleItems(s, deps(ai), { now: day2, limit: 10, db });
      expect((await get(s, b.id)).fitStatus).toBe("done");
    } finally {
      await close();
    }
  });

  it("a capped item with no recorded day is offered, and one capped today is not", async () => {
    const today = new Date("2031-03-10T15:00:00Z");
    const { s, source, db, close } = await setup({ cap: 5 });
    try {
      const unmarked = await item(s, source.id, { firstSeenAt: today, fitStatus: "capped" });
      const cappedToday = await item(s, source.id, { firstSeenAt: today, fitStatus: "capped", fit: { cappedOn: "2031-03-10" } });
      const ai = createFakeDriver();
      await scoreEligibleItems(s, deps(ai), { now: today, limit: 10, db });
      expect((await get(s, unmarked.id)).fitStatus).toBe("done");
      expect((await get(s, cappedToday.id)).fitStatus).toBe("capped");
      expect(scoreCalls(ai)).toBe(1);
    } finally {
      await close();
    }
  });

  it("two concurrent scoreItem calls one below the cap: exactly one model call", async () => {
    const { s, source, db, close } = await setup({ cap: 1 });
    try {
      const a = await item(s, source.id);
      const b = await item(s, source.id);
      const ai = createFakeDriver();
      const results = await Promise.all([
        scoreItem(s, a.id, deps(ai), { now: NOW, force: false, db }),
        scoreItem(s, b.id, deps(ai), { now: NOW, force: false, db }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual(["capped", "done"]);
      expect(scoreCalls(ai)).toBe(1);
    } finally {
      await close();
    }
  });

  it("FEED_SCORES_PER_DAY_MAX of 0 turns scoring off (cap 0 refuses)", async () => {
    const { s, source, db, close } = await setup({ cap: 0 });
    try {
      const row = await item(s, source.id);
      const ai = createFakeDriver();
      expect(await scoreItem(s, row.id, deps(ai), { now: NOW, force: false, db })).toEqual({ status: "capped", reason: "feed_cap" });
      expect(scoreCalls(ai)).toBe(0);
    } finally {
      await close();
    }
  });
});

describe("the credit meter", () => {
  it.each(["no_credits", "cap_task_day", "cap_day", "cap_global", "suspended"] as const)(
    "a %s refusal marks the item capped and rolls back the feed count",
    async (code) => {
      const { s, source, db, close } = await setup();
      try {
        const meter: Meter = { reserve: async () => ({ ok: false, code, message: code }), refund: freeMeter.refund };
        const row = await item(s, source.id);
        const ai = createFakeDriver();
        const result = await scoreItem(s, row.id, deps(ai, meter), { now: NOW, force: false, db });
        expect(result).toEqual({ status: "capped", reason: code });
        expect((await get(s, row.id)).fitStatus).toBe("capped");
        expect((await s.profile.feedScoreUsage()).count).toBe(0);
        expect(scoreCalls(ai)).toBe(0);
      } finally {
        await close();
      }
    },
  );

  it("a meter that throws rolls back both and the error surfaces", async () => {
    const { s, source, db, close } = await setup();
    try {
      const meter: Meter = {
        reserve: async () => {
          throw new Error("meter down");
        },
        refund: freeMeter.refund,
      };
      const row = await item(s, source.id);
      await expect(scoreItem(s, row.id, deps(createFakeDriver(), meter), { now: NOW, force: false, db })).rejects.toThrow("meter down");
      expect((await s.profile.feedScoreUsage()).count).toBe(0);
    } finally {
      await close();
    }
  });

  it("the database meter takes one credit for a score and returns it when the call fails", async () => {
    const { s, source, db, close } = await setup();
    try {
      await seedCreditsFor(db, s.userId, { allowance: 5, now: NOW });
      const meter = dbMeter({ globalCap: () => 100_000 });
      const ok = await item(s, source.id, { postingMd: BODY });
      const bad = await item(s, source.id, { postingMd: `${BODY}\nFit score: fail` });
      expect((await scoreItem(s, ok.id, deps(createFakeDriver(), meter), { now: NOW, force: false, db })).status).toBe("done");
      expect((await s.creditAccount.get())!.allowance).toBe(4);
      const failed = await scoreItem(s, bad.id, deps(createFakeDriver(), meter), { now: NOW, force: false, db });
      expect(failed.status).toBe("failed");
      expect((await s.creditAccount.get())!.allowance).toBe(4);
      // The failed call keeps its feed count.
      expect((await s.profile.feedScoreUsage()).count).toBe(2);
    } finally {
      await close();
    }
  });

  it("a database meter with no credits refuses and the item is capped", async () => {
    const { s, source, db, close } = await setup();
    try {
      await seedCreditsFor(db, s.userId, { allowance: 0, now: NOW });
      const row = await item(s, source.id);
      const result = await scoreItem(s, row.id, deps(createFakeDriver(), dbMeter({ globalCap: () => 100_000 })), { now: NOW, force: false, db });
      expect(result).toEqual({ status: "capped", reason: "no_credits" });
      expect((await s.profile.feedScoreUsage()).count).toBe(0);
    } finally {
      await close();
    }
  });
});

describe("failures", () => {
  it("a failed item is retried once in the next pass and not again", async () => {
    const { s, source, db, close } = await setup();
    try {
      const row = await item(s, source.id, { postingMd: `${BODY}\nFit score: fail` });
      const ai = createFakeDriver();
      await scoreEligibleItems(s, deps(ai), { now: NOW, limit: 10, db });
      expect(await get(s, row.id)).toMatchObject({ fitStatus: "failed", fit: { failedAttempts: 1 } });
      await scoreEligibleItems(s, deps(ai), { now: NOW, limit: 10, db });
      expect(await get(s, row.id)).toMatchObject({ fitStatus: "failed", fit: { failedAttempts: 2 } });
      expect(scoreCalls(ai)).toBe(2);
      await scoreEligibleItems(s, deps(ai), { now: NOW, limit: 10, db });
      expect(scoreCalls(ai)).toBe(2);
      // The retry reserved again.
      expect((await s.profile.feedScoreUsage()).count).toBe(2);
    } finally {
      await close();
    }
  });
});

describe("order", () => {
  it("scores tracked companies first, then newest", async () => {
    const { s, source, db, close } = await setup();
    try {
      const rss = await seedFeedSource(s, { kind: "rss", url: "https://example.com/feed.xml" });
      const rssNewest = await item(s, rss.id, { firstSeenAt: new Date(NOW.getTime()) });
      const older = await item(s, source.id, { firstSeenAt: new Date(NOW.getTime() - 3_600_000) });
      const newer = await item(s, source.id, { firstSeenAt: new Date(NOW.getTime() - 60_000) });
      const order: string[] = [];
      const ai = createFakeDriver({
        score_fit: (request) => {
          order.push(/Role: (.+)/.exec(request.prompt)?.[1] ?? request.prompt.slice(0, 40));
          return { score: 70, summary: "ok", pros: [], cons: [] };
        },
      });
      await scoreEligibleItems(s, deps(ai), { now: NOW, limit: 10, db });
      const done = await Promise.all([newer, older, rssNewest].map(async (r) => (await get(s, r.id)).updatedAt.getTime()));
      expect(done[0]).toBeLessThanOrEqual(done[1] + 1000);
      expect(order).toHaveLength(3);
      expect(order[0]).toContain((await get(s, newer.id)).roleTitle);
      expect(order[1]).toContain((await get(s, older.id)).roleTitle);
      expect(order[2]).toContain((await get(s, rssNewest.id)).roleTitle);
    } finally {
      await close();
    }
  });
});

describe("scoringStep", () => {
  const ctx = (s: Scoped, db: Db, over: Record<string, unknown> = {}) => ({
    now: NOW,
    limits: FULL_LIMITS,
    trigger: "cron" as const,
    deps: { fit: deps(createFakeDriver()), now: () => NOW, rand: () => 0.5, fetch: async () => ({ ok: false }) } as unknown as ScheduleDeps,
    touchedSourceIds: [],
    ...over,
    s,
    db,
  });

  it("runs for cron and command passes only, never for the Home fallback", async () => {
    const { s, source, db, close } = await setup();
    try {
      const row = await item(s, source.id);
      const home = await scoringStep(s, ctx(s, db, { limits: HOME_LIMITS, trigger: "home" }));
      expect(home).toBeUndefined();
      expect((await get(s, row.id)).fitStatus).toBe("none");
      const manual = await scoringStep(s, ctx(s, db, { trigger: "manual" }));
      expect(manual).toBeUndefined();
      const cron = await scoringStep(s, ctx(s, db));
      expect(cron).toEqual({ scoresReserved: 1, scoresRefused: 0 });
      expect((await get(s, row.id)).fitStatus).toBe("done");
    } finally {
      await close();
    }
  });

  it("uses profile.feed.scoresPerDay and stops when the pass budget is spent", async () => {
    const { s, source, db, close } = await setup({ cap: 1 });
    try {
      await item(s, source.id);
      await item(s, source.id);
      const result = await scoringStep(s, ctx(s, db));
      expect(result).toEqual({ scoresReserved: 1, scoresRefused: 1 });
      const stopped = await scoringStep(s, ctx(s, db, { budgetEndsAt: NOW.getTime() - 1 }));
      expect(stopped).toEqual({ scoresReserved: 0, scoresRefused: 0 });
    } finally {
      await close();
    }
  });
});
