import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem, stubFetch, readFeedFixture } from "../helpers/feed";
import { seedProfile } from "../helpers/profile";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createFakeDriver } from "@/lib/ai/fake";
import type { FitDeps } from "@/lib/fit/deps";
import { saveFeedItem, type SaveDeps } from "@/lib/feed/save";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { atsApiRequest } from "@/lib/intake/ats/match";
import { FIT_VERSION } from "@/lib/fit/stored";
import type { GuardedFetch } from "@/lib/intake/fetch-guard";

const NOW = new Date("2026-12-01T15:00:00Z");
const BODY = "About the job\nWe build tools for warehouse teams.";

async function setup(opts: { profile?: boolean } = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `save-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  if (opts.profile !== false) await seedProfile(s);
  const source = await seedFeedSource(s);
  return { db, close, s, source };
}
const fitDeps = (ai: FitDeps["ai"] = createFakeDriver()): FitDeps => ({ ai, now: () => NOW });
const deps = (fetch: GuardedFetch = stubFetch({}), ai?: FitDeps["ai"]): SaveDeps => ({ fetch, fit: fitDeps(ai === undefined ? createFakeDriver() : ai), now: () => NOW });
const get = async (s: Scoped, id: string) => (await s.feedItem.getById(id))!;

describe("saveFeedItem", () => {
  it("creates the job with source feed, the link, the text, the company's ats, in Saved with seven stages", async () => {
    const { s, source, close } = await setup();
    try {
      const tracked = (await s.company.getById(source.companyId!))!;
      const item = await seedFeedItem(s, source.id, { postingMd: BODY, location: "Berlin", workMode: "hybrid", roleTitle: "Product Designer", companyId: tracked.id, companyName: tracked.name });
      const result = await saveFeedItem(s, item.id, deps());
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.data).toMatchObject({ kind: "created", scoreJob: true });
      const job = (await s.opportunity.getBySlug(result.data.slug))!;
      expect(job).toMatchObject({ source: "feed", sourceUrl: item.url, postingMd: BODY, location: "Berlin", workMode: "hybrid" });
      const company = (await s.company.getById(job.companyId))!;
      expect(company).toMatchObject({ atsKind: "greenhouse" });
      const stages = await s.stage.listForOpportunity(job.id);
      expect(stages).toHaveLength(7);
      expect(stages.find((st) => st.id === job.currentStageId)?.kind).toBe("saved");
      const events = await s.event.listForOpportunity(job.id);
      const created = events.find((e) => e.kind === "created")!;
      expect(created.meta).toMatchObject({ via: "feed", sourceKind: "company" });
      const after = await get(s, item.id);
      expect(after).toMatchObject({ state: "saved", opportunityId: job.id });
    } finally {
      await close();
    }
  });

  it("an already saved item returns its job's slug and creates no second job", async () => {
    const { s, source, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id, { postingMd: BODY });
      const first = await saveFeedItem(s, item.id, deps());
      const second = await saveFeedItem(s, item.id, deps());
      expect(first.ok && second.ok).toBe(true);
      if (!first.ok || !second.ok) return;
      expect(second.data).toMatchObject({ kind: "already_saved", slug: first.data.slug, scoreJob: false });
      expect((await s.opportunity.listActiveForDedupe())).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("an item with no body gets one detail call first; a failed call continues with no text", async () => {
    const { s, source, close } = await setup();
    try {
      const company = (await s.company.getById(source.companyId!))!;
      const item = await seedFeedItem(s, source.id, { externalId: "4000000001", roleTitle: "Senior Product Designer", companyId: company.id });
      const url = atsApiRequest({ kind: "greenhouse", org: company.atsOrg!, region: "us", jobId: "4000000001" }).url;
      const fetch = stubFetch({ [url]: { text: readFeedFixture("greenhouse-detail.json"), contentType: "json" } });
      const result = await saveFeedItem(s, item.id, deps(fetch));
      expect(fetch.calls).toHaveLength(1);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const job = (await s.opportunity.getBySlug(result.data.slug))!;
      expect(job.postingMd).toContain("About the role");
    } finally {
      await close();
    }
    const b = await setup();
    try {
      const item = await seedFeedItem(b.s, b.source.id, { externalId: "4000000002" });
      const fetch = stubFetch({});
      const result = await saveFeedItem(b.s, item.id, deps(fetch));
      expect(fetch.calls).toHaveLength(1);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect((await b.s.opportunity.getBySlug(result.data.slug))!.postingMd).toBeNull();
    } finally {
      await b.close();
    }
  });

  it("an active duplicate links the item, sets saved and returns already_on_board with no new job", async () => {
    const { s, source, close } = await setup();
    try {
      const existing = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
      const item = await seedFeedItem(s, source.id, { postingMd: BODY, roleTitle: "Product Designer", companyName: "Northwind Traders" });
      const result = await saveFeedItem(s, item.id, deps());
      expect(result.ok && result.data).toMatchObject({ kind: "already_on_board", slug: existing.slug, scoreJob: false });
      expect(await get(s, item.id)).toMatchObject({ state: "saved", opportunityId: existing.id });
      expect(await s.opportunity.listActiveForDedupe()).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("a closed duplicate does not block the add, and the duplicates follow the primary", async () => {
    const { s, source, close } = await setup();
    try {
      const old = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
      await s.opportunity.update(old.id, { status: "closed", closedReason: "withdrawn", closedAt: NOW });
      const item = await seedFeedItem(s, source.id, { postingMd: BODY, roleTitle: "Product Designer", companyName: "Northwind Traders" });
      const dupe = await seedFeedItem(s, source.id, { postingMd: BODY, duplicateOfId: item.id, roleTitle: "Product Designer" });
      const result = await saveFeedItem(s, item.id, deps());
      expect(result.ok && result.data.kind).toBe("created");
      if (!result.ok) return;
      expect(result.data.slug).not.toBe(old.slug);
      expect(await get(s, dupe.id)).toMatchObject({ state: "saved", opportunityId: result.data.opportunityId });
    } finally {
      await close();
    }
  });

  it("copies a done fit to the job and queues no scoring; feed count unchanged", async () => {
    const { s, source, close } = await setup();
    try {
      const fit = { v: FIT_VERSION, score: 77, summary: "Good.", pros: ["a"], cons: [], modelId: "fake", scoredAt: NOW.toISOString() };
      const item = await seedFeedItem(s, source.id, { postingMd: BODY, fitStatus: "done", fitScore: 77, fit });
      const result = await saveFeedItem(s, item.id, deps());
      expect(result.ok && result.data.scoreJob).toBe(false);
      if (!result.ok) return;
      const job = (await s.opportunity.getBySlug(result.data.slug))!;
      expect(job).toMatchObject({ fitStatus: "done", fitScore: 77 });
      expect(job.fit).toMatchObject({ score: 77 });
    } finally {
      await close();
    }
  });

  it("an item with no fit queues the job for scoring outside the feed cap; scoreJob is false with AI off or no resume", async () => {
    const { s, source, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id, { postingMd: BODY });
      const result = await saveFeedItem(s, item.id, deps());
      expect(result.ok && result.data.scoreJob).toBe(true);
      if (!result.ok) return;
      expect((await s.opportunity.getBySlug(result.data.slug))!.fitStatus).toBe("pending");
      expect((await s.profile.feedScoreUsage()).count).toBe(0);
    } finally {
      await close();
    }
    const off = await setup();
    try {
      const item = await seedFeedItem(off.s, off.source.id, { postingMd: BODY });
      const result = await saveFeedItem(off.s, item.id, deps(stubFetch({}), null));
      expect(result.ok && result.data.scoreJob).toBe(false);
    } finally {
      await off.close();
    }
    const noResume = await setup({ profile: false });
    try {
      const item = await seedFeedItem(noResume.s, noResume.source.id, { postingMd: BODY });
      const result = await saveFeedItem(noResume.s, item.id, deps());
      expect(result.ok && result.data.scoreJob).toBe(false);
    } finally {
      await noResume.close();
    }
  });

  it("a createOpportunity failure keeps the item's state and returns its message", async () => {
    const { s, source, close } = await setup();
    try {
      const item = await seedFeedItem(s, source.id, { postingMd: BODY, roleTitle: "   " });
      const result = await saveFeedItem(s, item.id, deps());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.code).toBe("invalid");
      expect(result.message.length).toBeGreaterThan(0);
      expect(await get(s, item.id)).toMatchObject({ state: "new", opportunityId: null });
    } finally {
      await close();
    }
  });

  it("returns not_found for another user's item", async () => {
    const { s, source, db, close } = await setup();
    try {
      const other = scoped(db, (await createTestUser(db, "other-save@example.com")).id);
      const item = await seedFeedItem(s, source.id, { postingMd: BODY });
      const result = await saveFeedItem(other, item.id, deps());
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe("not_found");
    } finally {
      await close();
    }
  });
});
