import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { readFeedFixture, seedFeedItem, stubFetch, type StubRoute } from "../helpers/feed";
import { readFixture } from "../helpers/intake";
import { scoped, type Scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import { runDueScans, FULL_LIMITS, HOME_LIMITS, type RunDueScansInput, type ScheduleDeps } from "@/lib/feed/schedule";
import { trackCompany } from "@/lib/feed/sources";
import type { GuardedFetch, GuardResult } from "@/lib/intake/fetch-guard";
import type { PassSteps } from "@/lib/feed/steps";

const T0 = new Date("2026-12-01T10:00:00Z");
const board = (org: string) => `https://boards-api.greenhouse.io/v1/boards/${org}/jobs`;
const boardRoute = (jobs = 5): StubRoute => ({
  text: JSON.stringify({ jobs: JSON.parse(readFeedFixture("greenhouse-board.json")).jobs.slice(0, jobs) }),
});

async function user(db: Db, name: string): Promise<Scoped> {
  return scoped(db, (await createTestUser(db, `${name}-${Math.random().toString(36).slice(2)}@example.com`)).id);
}
async function track(s: Scoped, org: string): Promise<string> {
  const result = await trackCompany(s, { name: `Org ${org}`, link: `https://boards.greenhouse.io/${org}` }, T0, 100);
  if (!result.ok) throw new Error("track failed");
  return result.data.sourceId;
}
const pass = (over: Partial<RunDueScansInput> = {}): RunDueScansInput => ({ now: T0, budgetMs: 120_000, trigger: "cron", limits: FULL_LIMITS, ...over });
const sched = (fetch: GuardedFetch, over: Partial<ScheduleDeps> = {}): ScheduleDeps => ({
  fetch,
  now: () => T0,
  rand: () => 0,
  sleep: async () => {},
  scanOff: false,
  ...over,
});
const runs = async (s: Scoped, sourceId: string) => s.scanRun.listForSource(sourceId, 50);
const detailRoutes = (org: string): Record<string, StubRoute> =>
  Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`https://boards-api.greenhouse.io/v1/boards/${org}/jobs/400000000${n}`, { text: readFixture("greenhouse-job.json") } as StubRoute]));

describe("runDueScans", () => {
  it("returns { status: 'off' } at once when FEED_SCAN is off", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const sourceId = await track(a, "alpha");
      const fetch = stubFetch({ [board("alpha")]: boardRoute() });
      const report = await runDueScans(db, pass(), sched(fetch, { scanOff: true }));
      expect(report).toEqual({ status: "off", started: 0, skipped: 0, leftDue: 0, scoresReserved: 0, scoresRefused: 0, reports: [] });
      expect(fetch.calls).toHaveLength(0);
      expect(await runs(a, sourceId)).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("scans due sources and clears the lease", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const sourceId = await track(a, "alpha");
      const report = await runDueScans(db, pass(), sched(stubFetch({ [board("alpha")]: boardRoute(), ...detailRoutes("alpha") })));
      expect(report).toMatchObject({ status: "ran", started: 1, skipped: 0, leftDue: 0 });
      expect(report.reports).toHaveLength(1);
      const source = await a.feedSource.getById(sourceId);
      expect(source?.leaseUntil).toBeNull();
      expect(source?.nextScanAt.getTime()).toBe(T0.getTime() + 6 * 3_600_000);
      expect(await runs(a, sourceId)).toHaveLength(1);
      // Nothing is due any more.
      expect((await runDueScans(db, pass(), sched(stubFetch({})))).started).toBe(0);
    } finally {
      await close();
    }
  });

  it("two concurrent passes over one source: exactly one scans it", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const sourceId = await track(a, "alpha");
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const inner = stubFetch({ [board("alpha")]: boardRoute(1), ...detailRoutes("alpha") });
      const gated: GuardedFetch = async (url, options) => {
        await gate;
        return inner(url, options);
      };
      const first = runDueScans(db, pass(), sched(gated));
      await new Promise((resolve) => setTimeout(resolve, 100));
      const second = await runDueScans(db, pass(), sched(gated));
      expect(second.started).toBe(0);
      release();
      expect((await first).started).toBe(1);
      expect(await runs(a, sourceId)).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("an expired lease is taken again, a live one is not", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const live = await track(a, "live");
      const expired = await track(a, "expired");
      await a.feedSource.update(live, { leaseUntil: new Date(T0.getTime() + 60_000) });
      await a.feedSource.update(expired, { leaseUntil: new Date(T0.getTime() - 60_000) });
      const report = await runDueScans(db, pass(), sched(stubFetch({ [board("live")]: boardRoute(1), [board("expired")]: boardRoute(1) })));
      expect(report.started).toBe(1);
      expect(await runs(a, expired)).toHaveLength(1);
      expect(await runs(a, live)).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("leaves the lease cleared after a scan that throws, and the pass goes on", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const sourceId = await track(a, "alpha");
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const report = await runDueScans(db, pass(), sched(stubFetch({ [board("alpha")]: boardRoute(1) }), { rand: () => { throw new Error("boom"); } }));
      error.mockRestore();
      expect(report.started).toBe(1);
      expect((await a.feedSource.getById(sourceId))?.leaseUntil).toBeNull();
    } finally {
      await close();
    }
  });

  it("starts no new source with under 30 seconds of budget left and counts it leftDue", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const ids: string[] = [];
      for (let n = 0; n < 5; n += 1) ids.push(await track(a, `org${n}`));
      let time = T0.getTime();
      const routes = Object.fromEntries(ids.map((_, n) => [board(`org${n}`), boardRoute(1)]));
      const inner = stubFetch(routes);
      // Every request takes 40 seconds on the fake clock.
      const slow: GuardedFetch = async (url, options) => {
        time += 40_000;
        return inner(url, options);
      };
      const report = await runDueScans(db, pass({ budgetMs: 60_000 }), sched(slow, { now: () => new Date(time) }));
      expect(report.started).toBe(4);
      expect(report.leftDue).toBe(1);
    } finally {
      await close();
    }
  });

  it("stops a user's remaining sources at the request cap", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const ids: string[] = [];
      for (let n = 0; n < 6; n += 1) ids.push(await track(a, `org${n}`));
      const routes = Object.fromEntries(ids.map((_, n) => [board(`org${n}`), { text: JSON.stringify({ jobs: [] }) } as StubRoute]));
      const report = await runDueScans(db, pass({ limits: { ...FULL_LIMITS, requestsPerUser: 1 } }), sched(stubFetch(routes)));
      expect(report.started).toBe(4);
      expect(report.leftDue).toBe(2);
    } finally {
      await close();
    }
  });

  it("one failing source never stops the pass", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const bad = await track(a, "bad");
      const good = await track(a, "good");
      const report = await runDueScans(db, pass(), sched(stubFetch({ [board("good")]: boardRoute(1) })));
      expect(report.started).toBe(2);
      expect((await runs(a, bad))[0]).toMatchObject({ outcome: "failed", errorCode: "network_error" });
      expect((await runs(a, good))[0]).toMatchObject({ outcome: "ok" });
    } finally {
      await close();
    }
  });

  it("skips the rest of a pass's sources on a host that answered rate_limited", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      for (const org of ["aaa", "bbb", "ccc"]) await track(a, org);
      const limited: GuardResult = { ok: false, code: "rate_limited", message: "x", status: 429, retryAfterSeconds: 3600 };
      // Whichever source goes first gets the 429; the other two must not reach the host at all.
      const fetch = stubFetch({ [board("aaa")]: limited, [board("bbb")]: limited, [board("ccc")]: limited });
      await runDueScans(db, pass(), sched(fetch));
      // Only the first request reached the host; the rest were refused by the limiter.
      expect(fetch.calls.filter((c) => new URL(c.url).hostname === "boards-api.greenhouse.io")).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("a pass for user A writes nothing for user B", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const b = await user(db, "b");
      const aSource = await track(a, "alpha");
      const bSource = await track(b, "bravo");
      const fetch = stubFetch({ [board("alpha")]: boardRoute(2), [board("bravo")]: boardRoute(2) });
      await runDueScans(db, pass({ userId: a.userId }), sched(fetch));
      expect(await runs(a, aSource)).toHaveLength(1);
      expect(await runs(b, bSource)).toHaveLength(0);
      expect(await b.feedItem.listBySource(bSource)).toHaveLength(0);
      expect((await b.feedSource.getById(bSource))?.lastScanAt).toBeNull();
      expect(fetch.calls.some((c) => c.url.includes("bravo"))).toBe(false);
    } finally {
      await close();
    }
  });

  it("without userId every user is scanned and each item belongs to its own user", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const b = await user(db, "b");
      const aSource = await track(a, "alpha");
      const bSource = await track(b, "bravo");
      await runDueScans(db, pass(), sched(stubFetch({ [board("alpha")]: boardRoute(2), [board("bravo")]: boardRoute(3) })));
      expect(await a.feedItem.listBySource(aSource)).toHaveLength(2);
      expect(await b.feedItem.listBySource(bSource)).toHaveLength(3);
      expect((await a.feedItem.listBySource(aSource)).every((i) => i.userId === a.userId)).toBe(true);
      expect((await b.feedItem.listBySource(bSource)).every((i) => i.userId === b.userId)).toBe(true);
    } finally {
      await close();
    }
  });

  it("runs the user steps only for users touched, once each, and the pre and post steps once", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const b = await user(db, "b");
      await user(db, "idle");
      await track(a, "alpha");
      await track(a, "alpha2");
      await track(b, "bravo");
      const seen: { userId: string; sources: number }[] = [];
      const order: string[] = [];
      const steps: PassSteps = {
        preSteps: [async () => void order.push("pre")],
        userSteps: [
          async (s, ctx) => {
            seen.push({ userId: s.userId, sources: ctx.touchedSourceIds.length });
            order.push("user");
            return { scoresReserved: 2, scoresRefused: 1 };
          },
        ],
        postSteps: [async () => void order.push("post")],
      };
      const fetch = stubFetch({ [board("alpha")]: boardRoute(1), [board("alpha2")]: boardRoute(1), [board("bravo")]: boardRoute(1) });
      const report = await runDueScans(db, pass(), sched(fetch, { steps }));
      expect(seen.sort((x, y) => x.userId.localeCompare(y.userId))).toEqual(
        [{ userId: a.userId, sources: 2 }, { userId: b.userId, sources: 1 }].sort((x, y) => x.userId.localeCompare(y.userId)),
      );
      expect(order).toEqual(["pre", "user", "user", "post"]);
      expect(report).toMatchObject({ scoresReserved: 4, scoresRefused: 2 });
    } finally {
      await close();
    }
  });

  it("a failing step never stops the pass", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      await track(a, "alpha");
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const steps: PassSteps = {
        preSteps: [async () => { throw new Error("pre"); }],
        userSteps: [async () => { throw new Error("user"); }],
        postSteps: [async () => { throw new Error("post"); }],
      };
      const report = await runDueScans(db, pass(), sched(stubFetch({ [board("alpha")]: boardRoute(1) }), { steps }));
      error.mockRestore();
      expect(report.started).toBe(1);
    } finally {
      await close();
    }
  });

  it("runs retention as a user step by default", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const sourceId = await track(a, "alpha");
      await seedFeedItem(a, sourceId, { externalId: "ancient", state: "expired", lastSeenAt: new Date(T0.getTime() - 200 * 86_400_000) });
      await runDueScans(db, pass(), sched(stubFetch({ [board("alpha")]: boardRoute(1) })));
      expect(await a.feedItem.getBySourceExternal(sourceId, "ancient")).toBeNull();
    } finally {
      await close();
    }
  });

  it("applies the per-source ceiling: the signal a reader gets aborts, and the scan fails as a timeout", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const sourceId = await track(a, "alpha");
      // A budget of 80 ms makes the source's ceiling min(60 s, 80 ms).
      const hanging: GuardedFetch = (_url, options) =>
        new Promise<GuardResult>((resolve) => {
          options.signal?.addEventListener("abort", () => resolve({ ok: false, code: "timeout", message: "timeout" }));
        });
      const started = Date.now();
      await runDueScans(db, pass({ budgetMs: 80 }), sched(hanging, { now: () => new Date() }));
      expect(Date.now() - started).toBeLessThan(5000);
      expect((await runs(a, sourceId))[0]).toMatchObject({ outcome: "failed", errorCode: "timeout" });
    } finally {
      await close();
    }
  });

  it("HOME_LIMITS scan at most 5 sources with 3 detail calls each and no scoring", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const routes: Record<string, StubRoute> = {};
      for (let n = 0; n < 8; n += 1) {
        await track(a, `org${n}`);
        routes[board(`org${n}`)] = boardRoute(5);
        Object.assign(routes, detailRoutes(`org${n}`));
      }
      expect(HOME_LIMITS).toMatchObject({ sourcesPerUser: 5, detailCallsPerSource: 3, score: false });
      const report = await runDueScans(db, pass({ trigger: "home", budgetMs: 20_000, userId: a.userId, limits: HOME_LIMITS }), sched(stubFetch(routes)));
      expect(report.started).toBe(5);
      expect(report.reports.every((r) => r.details === 3)).toBe(true);
      expect(report.scoresReserved).toBe(0);
    } finally {
      await close();
    }
  });
});
