import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { leverPage, readFeedFixture, seedFeedSource, stubFetch, type StubRoute } from "../helpers/feed";
import { readFixture } from "../helpers/intake";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { scanSource, type ScanInput } from "@/lib/feed/scan";
import { trackCompany } from "@/lib/feed/sources";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";
import * as schema from "@/lib/db/schema";

const T0 = new Date("2026-12-01T10:00:00Z");
const at = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);
const GH_URL = "https://boards-api.greenhouse.io/v1/boards/northwind/jobs";
const ghDetail = (id: number | string) => `https://boards-api.greenhouse.io/v1/boards/northwind/jobs/${id}`;
const leverUrl = (skip: number) => `https://api.lever.co/v0/postings/northwind?mode=json&limit=50&skip=${skip}`;
const ROBOTS_OK: StubRoute = { text: "User-agent: *\nAllow: /\n" };

const input = (over: Partial<ScanInput> = {}): ScanInput => ({ trigger: "cron", now: T0, budgetMs: 60_000, maxDetailCalls: 10, ...over });
const deps = (routes: Record<string, StubRoute>, now: () => Date = () => T0) => ({ fetch: stubFetch(routes), now, rand: () => 0 });

async function setup(link = "https://boards.greenhouse.io/northwind") {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `scan-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  const tracked = await trackCompany(s, { name: "Northwind Traders", link }, T0, 100);
  if (!tracked.ok) throw new Error("track failed");
  return { db, close, s, sourceId: tracked.data.sourceId, companyId: tracked.data.companyId, user };
}
const scan = async (s: Scoped, sourceId: string, i: ScanInput, d: ReturnType<typeof deps>) => {
  const result = await scanSource(s, sourceId, i, d);
  if (!result.ok) throw new Error(result.code);
  return result.data;
};
const allGh = (extra: Record<string, StubRoute> = {}): Record<string, StubRoute> => ({
  [GH_URL]: { text: readFeedFixture("greenhouse-board.json") },
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [ghDetail(4000000000 + n), { text: readFixture("greenhouse-job.json") } as StubRoute])),
  ...extra,
});

describe("scanSource", () => {
  it("scans a Greenhouse board: items, scan_run counts, listed_count, etag, health ok, last_success_at, next_scan_at now+6h", async () => {
    const { s, close, sourceId } = await setup();
    try {
      const routes = allGh();
      routes[GH_URL] = { ok: true, data: { url: GH_URL, status: 200, contentType: "json", body: readFeedFixture("greenhouse-board.json"), redirects: 0, etag: '"v1"', lastModified: null, retryAfterSeconds: null } };
      const report = await scan(s, sourceId, input(), deps(routes));
      expect(report).toMatchObject({ outcome: "ok", errorCode: null, kind: "company", host: "boards-api.greenhouse.io", listed: 5, newItems: 5, details: 5, requests: 6 });
      const source = await s.feedSource.getById(sourceId);
      expect(source).toMatchObject({ health: "ok", consecutiveFailures: 0, listedCount: 5, etag: '"v1"', errorCode: null });
      expect(source?.lastSuccessAt?.toISOString()).toBe(T0.toISOString());
      expect(source?.nextScanAt.toISOString()).toBe(at(6).toISOString());
      const runs = await s.scanRun.listForSource(sourceId, 5);
      expect(runs).toHaveLength(1);
      expect(runs[0]).toMatchObject({ trigger: "cron", outcome: "ok", newItems: 5, listed: 5, details: 5, requests: 6 });
      const items = await s.feedItem.listBySource(sourceId);
      expect(items).toHaveLength(5);
      expect(items.every((i) => i.postingMd !== null && i.detailFetchedAt !== null)).toBe(true);
    } finally {
      await close();
    }
  });

  it("makes detail calls for new passing items, newest first, at most maxDetailCalls (10, or 3 on the first scan)", async () => {
    const jobs = (n: number) =>
      JSON.stringify({
        jobs: Array.from({ length: n }, (_, i) => ({
          id: 6000000000 + i,
          title: `Designer ${i}`,
          location: { name: "Remote" },
          absolute_url: `https://job-boards.greenhouse.io/northwind/jobs/${6000000000 + i}`,
          first_published: new Date(Date.UTC(2026, 10, 1) + i * 3_600_000).toISOString(),
        })),
      });
    const detailRoutes = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [ghDetail(6000000000 + i), { text: readFixture("greenhouse-job.json") } as StubRoute]),
    );
    for (const [max, expected] of [[10, 10], [3, 3]] as const) {
      const { s, close, sourceId } = await setup();
      try {
        const report = await scan(s, sourceId, input({ maxDetailCalls: max, trigger: max === 3 ? "first" : "cron" }), deps({ [GH_URL]: { text: jobs(12) }, ...detailRoutes }));
        expect(report.details).toBe(expected);
        const withBody = (await s.feedItem.listBySource(sourceId)).filter((i) => i.postingMd !== null).map((i) => i.externalId).sort();
        const newest = Array.from({ length: expected }, (_, k) => String(6000000011 - k)).sort();
        expect(withBody).toEqual(newest);
      } finally {
        await close();
      }
    }
  });

  it("a failed detail call increments detail_attempts and an item stops trying after 3", async () => {
    const { s, close, sourceId } = await setup();
    try {
      const routes: Record<string, StubRoute> = { [GH_URL]: { text: JSON.stringify({ jobs: JSON.parse(readFeedFixture("greenhouse-board.json")).jobs.slice(0, 1) }) } };
      const calls: number[] = [];
      for (let i = 0; i < 4; i += 1) {
        const d = deps(routes);
        const report = await scan(s, sourceId, input({ now: at(i * 6) }), d);
        calls.push(report.details);
      }
      expect(calls).toEqual([1, 1, 1, 0]);
      expect((await s.feedItem.listBySource(sourceId))[0]).toMatchObject({ detailAttempts: 3, postingMd: null });
    } finally {
      await close();
    }
  });

  it("a detail result sets the body and reruns the filters", async () => {
    const { s, close, sourceId } = await setup();
    try {
      await s.profile.upsert({ preferences: { ...DEFAULT_PREFERENCES, workModes: ["remote"] } });
      await scan(s, sourceId, input(), deps(allGh()));
      const items = await s.feedItem.listBySource(sourceId);
      // 4000000002 is "Remote, Europe" in the listing; its detail says hybrid, so it fails after the call.
      const remote = items.find((i) => i.externalId === "4000000002")!;
      expect(remote).toMatchObject({ workMode: "hybrid", filterPass: false });
      expect(remote.postingMd).toContain("About the role");
    } finally {
      await close();
    }
  });

  it("reports one changed role when one title changes between two scans", async () => {
    const { s, close, sourceId } = await setup();
    try {
      await scan(s, sourceId, input(), deps(allGh()));
      const report = await scan(s, sourceId, input({ now: at(6) }), deps(allGh({ [GH_URL]: { text: readFeedFixture("greenhouse-board-changed.json") } })));
      expect(report).toMatchObject({ changedItems: 1, newItems: 0, missingItems: 0 });
      expect((await s.scanRun.listForSource(sourceId, 5)).map((r) => r.changedItems).sort()).toEqual([0, 1]);
    } finally {
      await close();
    }
  });

  it("a role absent from two complete scans is expired", async () => {
    const { s, close, sourceId } = await setup();
    try {
      await scan(s, sourceId, input(), deps(allGh()));
      const trimmed = JSON.stringify({ jobs: JSON.parse(readFeedFixture("greenhouse-board.json")).jobs.slice(1) });
      await scan(s, sourceId, input({ now: at(6) }), deps(allGh({ [GH_URL]: { text: trimmed } })));
      const mid = (await s.feedItem.getBySourceExternal(sourceId, "4000000001"))!;
      expect(mid.state).toBe("new");
      expect(mid.goneAt?.toISOString()).toBe(at(6).toISOString());
      const report = await scan(s, sourceId, input({ now: at(12) }), deps(allGh({ [GH_URL]: { text: trimmed } })));
      expect(report.expiredItems).toBe(1);
      expect((await s.feedItem.getBySourceExternal(sourceId, "4000000001"))!.state).toBe("expired");
    } finally {
      await close();
    }
  });

  it("a 304 ends as not_modified, counts nobody missing and keeps listed_count", async () => {
    const { s, close, sourceId } = await setup();
    try {
      const first = allGh();
      first[GH_URL] = { ok: true, data: { url: GH_URL, status: 200, contentType: "json", body: readFeedFixture("greenhouse-board.json"), redirects: 0, etag: '"v1"', lastModified: null, retryAfterSeconds: null } };
      await scan(s, sourceId, input(), deps(first));
      const second = allGh();
      second[GH_URL] = { ok: true, data: { url: GH_URL, status: 304, contentType: "json", body: "", redirects: 0, etag: '"v1"', lastModified: null, retryAfterSeconds: null } };
      const d = deps(second);
      const report = await scan(s, sourceId, input({ now: at(6) }), d);
      expect(report).toMatchObject({ outcome: "not_modified", missingItems: 0, newItems: 0, details: 0 });
      expect(d.fetch.calls[0]!.options.conditional).toEqual({ etag: '"v1"', lastModified: null });
      expect(await s.feedSource.getById(sourceId)).toMatchObject({ listedCount: 5, etag: '"v1"', health: "ok" });
      expect((await s.feedItem.listBySource(sourceId)).every((i) => i.state === "new" && i.missingScans === 0)).toBe(true);
    } finally {
      await close();
    }
  });

  describe("health and backoff", () => {
    it("a network failure is outcome failed, health warning, failures 1, next scan one interval out", async () => {
      const { s, close, sourceId } = await setup();
      try {
        const report = await scan(s, sourceId, input(), deps({}));
        expect(report).toMatchObject({ outcome: "failed", errorCode: "network_error" });
        const source = await s.feedSource.getById(sourceId);
        expect(source).toMatchObject({ health: "warning", consecutiveFailures: 1, errorCode: "network_error", lastSuccessAt: null });
        expect(source?.nextScanAt.toISOString()).toBe(at(6).toISOString());
        expect((await s.scanRun.listForSource(sourceId, 1))[0]).toMatchObject({ outcome: "failed", errorCode: "network_error" });
      } finally {
        await close();
      }
    });

    it("three failures make the source failing and the fourth scan backs off twice as long as the third", async () => {
      const { s, close, sourceId } = await setup();
      try {
        const waits: number[] = [];
        for (let i = 0; i < 4; i += 1) {
          await scan(s, sourceId, input({ now: T0 }), deps({}));
          waits.push(((await s.feedSource.getById(sourceId))!.nextScanAt.getTime() - T0.getTime()) / 3_600_000);
        }
        expect(waits).toEqual([6, 6, 12, 24]);
        expect(await s.feedSource.getById(sourceId)).toMatchObject({ health: "failing", consecutiveFailures: 4 });
      } finally {
        await close();
      }
    });

    it("a success after failures returns health to ok and failures to 0", async () => {
      const { s, close, sourceId } = await setup();
      try {
        for (let i = 0; i < 3; i += 1) await scan(s, sourceId, input(), deps({}));
        await scan(s, sourceId, input(), deps(allGh()));
        expect(await s.feedSource.getById(sourceId)).toMatchObject({ health: "ok", consecutiveFailures: 0, errorCode: null });
      } finally {
        await close();
      }
    });

    it("rate_limited with Retry-After moves next_scan_at past the interval and sets retryAfterSeconds on the report", async () => {
      const { s, close, sourceId } = await setup();
      try {
        await s.feedSource.update(sourceId, { intervalHours: 3 });
        const limited: StubRoute = { ok: false, code: "rate_limited", message: "x", status: 429, retryAfterSeconds: 7200 };
        const report = await scan(s, sourceId, input(), deps({ [GH_URL]: limited }));
        expect(report).toMatchObject({ outcome: "failed", errorCode: "rate_limited", retryAfterSeconds: 7200 });
        // The later of 3 hours and 2 hours.
        expect((await s.feedSource.getById(sourceId))!.nextScanAt.toISOString()).toBe(at(3).toISOString());
        await scan(s, sourceId, input(), deps({ [GH_URL]: { ...limited, retryAfterSeconds: 4 * 3600 } as StubRoute }));
        expect((await s.feedSource.getById(sourceId))!.nextScanAt.getTime()).toBeGreaterThanOrEqual(at(4).getTime());
      } finally {
        await close();
      }
    });
  });

  it("a Lever listing that fails on page 2 is outcome partial and expires nothing", async () => {
    const { s, close, sourceId } = await setup("https://jobs.lever.co/northwind");
    try {
      const full = { [leverUrl(0)]: { text: leverPage(50) }, [leverUrl(50)]: { text: leverPage(10, 50) } } as Record<string, StubRoute>;
      expect((await scan(s, sourceId, input(), deps(full))).outcome).toBe("ok");
      expect(await s.feedSource.getById(sourceId)).toMatchObject({ listedCount: 60 });
      const partial = { [leverUrl(0)]: { text: leverPage(50) } } as Record<string, StubRoute>;
      for (let i = 1; i <= 3; i += 1) {
        const report = await scan(s, sourceId, input({ now: at(i * 6) }), deps(partial));
        expect(report).toMatchObject({ outcome: "partial", errorCode: "network_error", missingItems: 0, expiredItems: 0 });
      }
      const items = await s.feedItem.listBySource(sourceId);
      expect(items).toHaveLength(60);
      expect(items.every((i) => i.state === "new" && i.goneAt === null)).toBe(true);
      // A partial listing counts as a success for health (D4) and keeps the last complete count.
      expect(await s.feedSource.getById(sourceId)).toMatchObject({ health: "ok", listedCount: 60, errorCode: "network_error" });
    } finally {
      await close();
    }
  });

  describe("sources that cannot be read", () => {
    async function careersSource(url: string | null) {
      const base = await setup();
      await base.s.company.update(base.companyId, { atsKind: url ? "other" : null, atsOrg: null, careersUrl: url });
      return base;
    }

    it("LinkedIn careers_url is unsupported login_required with zero requests", async () => {
      const { s, close, sourceId } = await careersSource("https://www.linkedin.com/company/northwind/jobs");
      try {
        const d = deps({});
        const report = await scan(s, sourceId, input(), d);
        expect(report).toMatchObject({ outcome: "unsupported", errorCode: "login_required", requests: 0 });
        expect(d.fetch.calls).toHaveLength(0);
        expect(await s.feedSource.getById(sourceId)).toMatchObject({ health: "unsupported", errorCode: "login_required" });
      } finally {
        await close();
      }
    });

    it("a company with no ats and no careers_url is unsupported no_link", async () => {
      const { s, close, sourceId } = await careersSource(null);
      try {
        expect(await scan(s, sourceId, input(), deps({}))).toMatchObject({ outcome: "unsupported", errorCode: "no_link", requests: 0 });
      } finally {
        await close();
      }
    });

    it("a script-rendered careers host is unsupported script_rendered and health unsupported", async () => {
      const { s, close, sourceId } = await careersSource("https://northwind.myworkdayjobs.com/en-US/careers");
      try {
        const d = deps({});
        expect(await scan(s, sourceId, input(), d)).toMatchObject({ outcome: "unsupported", errorCode: "script_rendered", requests: 0 });
        expect(d.fetch.calls).toHaveLength(0);
        expect((await s.feedSource.getById(sourceId))?.health).toBe("unsupported");
      } finally {
        await close();
      }
    });

    it("robots_disallowed is unsupported and stores the robots answer", async () => {
      const { s, close, sourceId } = await careersSource("https://northwind.example/careers");
      try {
        const routes = { "https://northwind.example/robots.txt": { text: readFeedFixture("robots-disallow.txt") } } as Record<string, StubRoute>;
        const report = await scan(s, sourceId, input(), deps(routes));
        expect(report).toMatchObject({ outcome: "unsupported", errorCode: "robots_disallowed", requests: 1 });
        expect(await s.feedSource.getById(sourceId)).toMatchObject({ health: "unsupported", robotsAllowed: false });
      } finally {
        await close();
      }
    });

    it("robots_unreachable ends as skipped and leaves health unchanged", async () => {
      const { s, close, sourceId } = await careersSource("https://northwind.example/careers");
      try {
        await s.feedSource.update(sourceId, { health: "warning", consecutiveFailures: 1 });
        const routes = { "https://northwind.example/robots.txt": { ok: false, code: "http_error", message: "x", status: 502 } } as Record<string, StubRoute>;
        const report = await scan(s, sourceId, input(), deps(routes));
        expect(report).toMatchObject({ outcome: "skipped", errorCode: "robots_unreachable" });
        expect(await s.feedSource.getById(sourceId)).toMatchObject({ health: "warning", consecutiveFailures: 1 });
      } finally {
        await close();
      }
    });

    it("an embed found on a careers page writes ats_kind to the company and scans with that vendor", async () => {
      const { s, close, sourceId, companyId } = await careersSource("https://northwind.example/careers");
      try {
        const routes = allGh({
          "https://northwind.example/robots.txt": ROBOTS_OK,
          "https://northwind.example/careers": { text: readFeedFixture("careers-embed.html") },
        });
        const report = await scan(s, sourceId, input(), deps(routes));
        expect(report).toMatchObject({ outcome: "ok", listed: 5, newItems: 5, details: 5 });
        expect(await s.company.getById(companyId)).toMatchObject({ atsKind: "greenhouse", atsOrg: "northwind", atsRegion: "us", careersUrl: "https://northwind.example/careers" });
        // robots (1) + careers page (1) + board (1) + five details, read through the vendor
        expect(report.requests).toBe(8);
        expect((await s.feedSource.getById(sourceId))?.robotsAllowed).toBe(true);
      } finally {
        await close();
      }
    });
  });

  it("over_limit makes the outcome partial with error_code over_limit", async () => {
    const { s, close, sourceId, db } = await setup();
    try {
      const rows = Array.from({ length: 3000 }, (_, n) => ({
        userId: s.userId,
        sourceId,
        externalId: `bulk-${n}`,
        url: `https://x.test/${n}`,
        companyName: "Northwind Traders",
        roleTitle: `Bulk ${n}`,
        listingHash: "0".repeat(16),
        dedupeHash: `h${n}`,
        // Every row has a body hash, so no detail call is made for the board's own items.
        bodyHash: "0".repeat(16),
      }));
      await db.insert(schema.feedItem).values(rows);
      const report = await scan(s, sourceId, input(), deps(allGh()));
      expect(report).toMatchObject({ outcome: "partial", errorCode: "over_limit", newItems: 0 });
      expect((await s.feedSource.getById(sourceId))?.health).toBe("ok");
    } finally {
      await close();
    }
  });

  it("returns not_found for another user's source id", async () => {
    const { s, close, sourceId, db } = await setup();
    try {
      const other = scoped(db, (await createTestUser(db, "scan-other@example.com")).id);
      expect(await scanSource(other, sourceId, input(), deps({}))).toMatchObject({ ok: false, code: "not_found" });
      expect(await s.scanRun.listForSource(sourceId, 5)).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("records ms from the injected clock and counts requests including detail calls", async () => {
    const { s, close, sourceId } = await setup();
    try {
      let calls = 0;
      const clock = () => (calls++ === 0 ? T0 : new Date(T0.getTime() + 2500));
      const board = JSON.stringify({ jobs: JSON.parse(readFeedFixture("greenhouse-board.json")).jobs.slice(0, 2) });
      const report = await scan(s, sourceId, input(), deps(allGh({ [GH_URL]: { text: board } }), clock));
      expect(report.ms).toBe(2500);
      expect(report.requests).toBe(3);
      expect((await s.scanRun.listForSource(sourceId, 1))[0]).toMatchObject({ ms: 2500, requests: 3 });
    } finally {
      await close();
    }
  });

  it("a source of a kind with no reader yet is skipped and leaves health alone", async () => {
    const { s, close } = await setup();
    try {
      const rss = await seedFeedSource(s, { kind: "rss", url: "https://x.test/feed.xml" });
      const report = await scan(s, rss.id, input(), deps({}));
      expect(report).toMatchObject({ outcome: "skipped", kind: "rss", requests: 0 });
      expect((await s.feedSource.getById(rss.id))?.health).toBe("ok");
    } finally {
      await close();
    }
  });
});
