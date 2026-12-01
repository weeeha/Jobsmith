import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem, stubFetch } from "../helpers/feed";
import { seedProfile } from "../helpers/profile";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { scoped } from "@/lib/db/scoped";
import { createFakeDriver } from "@/lib/ai/fake";
import type { FitDeps } from "@/lib/fit/deps";
import { loadItemDetail } from "@/lib/feed/detail";
import { openItem, runQueuedScore, scoreThisJob } from "@/lib/feed/open";
import { saveFeedItem } from "@/lib/feed/save";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

const NOW = new Date("2026-12-01T15:00:00Z");
const BODY = "About the job\nWe build tools for warehouse teams.";
const fitDeps = (ai: FitDeps["ai"] = createFakeDriver()): FitDeps => ({ ai, now: () => NOW });
const deps = (ai?: FitDeps["ai"]) => ({ fetch: stubFetch({}), fit: fitDeps(ai), now: () => NOW });

async function setup(preferences: unknown = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `detail-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await seedProfile(s, { preferences });
  return { db, close, s, source: await seedFeedSource(s) };
}

describe("loadItemDetail", () => {
  it("loads the body, the recomputed filter checks and the source label", async () => {
    const { s, source, close } = await setup({ ...DEFAULT_PREFERENCES, titlesExclude: ["junior"] });
    try {
      const item = await seedFeedItem(s, source.id, { roleTitle: "Junior Designer", postingMd: BODY, filterPass: true });
      const detail = (await loadItemDetail(s, item.id, { now: NOW, aiOn: true }))!;
      expect(detail.bodyMd).toBe(BODY);
      expect(detail.hardFilters.failed).toEqual(["title"]);
      expect(detail.hardFilters.checks.find((c) => c.filter === "title")?.outcome).toBe("fails");
      expect(detail.sourceLabel).toMatch(/Northwind Traders/);
      expect(detail.originalUrl).toBe(item.url);
      expect(detail.fit.view).toBe("unscored");
    } finally {
      await close();
    }
  });

  it("a closed duplicate reads 'You had this job before' with that job's slug", async () => {
    const { s, source, close } = await setup();
    try {
      const old = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
      await s.opportunity.update(old.id, { status: "closed", closedReason: "withdrawn", closedAt: NOW });
      const item = await seedFeedItem(s, source.id, { roleTitle: "Product Designer", companyName: "Northwind Traders", postingMd: BODY });
      const detail = (await loadItemDetail(s, item.id, { now: NOW, aiOn: true }))!;
      expect(detail.closedDuplicate).toEqual({ slug: old.slug });
      expect(detail.onBoard).toBeNull();
    } finally {
      await close();
    }
  });

  it("an item whose role is active on the board, and a saved item, show 'On your board' with the job link", async () => {
    const { s, source, close } = await setup();
    try {
      const existing = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
      const twin = await seedFeedItem(s, source.id, { roleTitle: "Product Designer", companyName: "Northwind Traders", postingMd: BODY });
      expect((await loadItemDetail(s, twin.id, { now: NOW, aiOn: true }))!.onBoard).toEqual({ slug: existing.slug });
      const other = await seedFeedItem(s, source.id, { roleTitle: "Researcher", postingMd: BODY });
      const saved = await saveFeedItem(s, other.id, { fetch: stubFetch({}), fit: fitDeps(), now: () => NOW });
      if (!saved.ok) throw new Error("save failed");
      expect((await loadItemDetail(s, other.id, { now: NOW, aiOn: true }))!.onBoard).toEqual({ slug: saved.data.slug });
    } finally {
      await close();
    }
  });

  it("carries an attribution for a preset item and is null for another user's item", async () => {
    const { s, source, db, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id, { attribution: "Remotive", postingMd: BODY });
      expect((await loadItemDetail(s, item.id, { now: NOW, aiOn: true }))!.attribution).toBe("Remotive");
      const stranger = scoped(db, (await createTestUser(db, "detail-stranger@example.com")).id);
      expect(await loadItemDetail(stranger, item.id, { now: NOW, aiOn: true })).toBeNull();
    } finally {
      await close();
    }
  });
});

describe("opening an item", () => {
  it("marks a new item seen and queues an eligible unscored item, which scores under the cap", async () => {
    const { s, source, db, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id, { postingMd: BODY });
      const ai = createFakeDriver();
      const opened = await openItem(s, item.id, deps(ai));
      expect(opened.ok && opened.data.queued).toBe(true);
      expect(await s.feedItem.getById(item.id)).toMatchObject({ state: "seen", fitStatus: "pending" });
      await runQueuedScore(s, item.id, fitDeps(ai), db);
      expect(await s.feedItem.getById(item.id)).toMatchObject({ fitStatus: "done", fitScore: 64 });
      expect((await s.profile.feedScoreUsage()).count).toBe(1);
    } finally {
      await close();
    }
  });

  it("an item that misses the filters scores nothing on open, and Score this job scores it with force under the cap", async () => {
    const { s, source, db, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id, { postingMd: BODY, filterPass: false, filterFailed: ["location"] });
      const ai = createFakeDriver();
      const opened = await openItem(s, item.id, deps(ai));
      expect(opened.ok && opened.data.queued).toBe(false);
      expect(ai.calls.filter((c) => c.task === "score_fit")).toHaveLength(0);
      expect((await s.feedItem.getById(item.id))!.fitStatus).toBe("none");
      const scored = await scoreThisJob(s, item.id, fitDeps(ai), db);
      expect(scored.ok && scored.data.status).toBe("done");
      expect((await s.profile.feedScoreUsage()).count).toBe(1);
    } finally {
      await close();
    }
  });

  it("opening does not retry a capped or failed item, and AI off queues nothing", async () => {
    const { s, source, close } = await setup();
    try {
      const capped = await seedFeedItem(s, source.id, { postingMd: BODY, fitStatus: "capped" });
      const failed = await seedFeedItem(s, source.id, { postingMd: BODY, fitStatus: "failed" });
      const plain = await seedFeedItem(s, source.id, { postingMd: BODY });
      expect((await openItem(s, capped.id, deps()))).toMatchObject({ ok: true, data: { queued: false } });
      expect((await openItem(s, failed.id, deps()))).toMatchObject({ ok: true, data: { queued: false } });
      expect((await openItem(s, plain.id, deps(null)))).toMatchObject({ ok: true, data: { queued: false } });
    } finally {
      await close();
    }
  });

  it("an item with no body gets one detail call on open; not_found for a stranger's item", async () => {
    const { s, source, db, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id);
      const fetch = stubFetch({});
      await openItem(s, item.id, { fetch, fit: fitDeps(), now: () => NOW });
      expect(fetch.calls).toHaveLength(1);
      const stranger = scoped(db, (await createTestUser(db, "open-stranger@example.com")).id);
      const result = await openItem(stranger, item.id, deps());
      expect(!result.ok && result.code).toBe("not_found");
    } finally {
      await close();
    }
  });

  it("a failing run is recorded as failed, never left pending", async () => {
    const { s, source, db, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id, { postingMd: `${BODY}\nFit score: fail` });
      await openItem(s, item.id, deps());
      await runQueuedScore(s, item.id, fitDeps(), db);
      expect((await s.feedItem.getById(item.id))!.fitStatus).toBe("failed");
    } finally {
      await close();
    }
  });
});
