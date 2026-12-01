import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { entry, listing, seedFeedSource, seedFeedItem, seedItems } from "../helpers/feed";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { applyListing, applyDetail, bodyHash } from "@/lib/feed/items";
import { boardMatch } from "@/lib/feed/dedupe";
import { createOpportunity } from "@/lib/pipeline/create";
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences/schema";
import { listingHash } from "@/lib/feed/listing/types";
import { FEED_LIMITS } from "@/lib/feed/values";

const T0 = new Date("2026-12-01T10:00:00Z");
const at = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);
const prefs = (over: Partial<Preferences> = {}): Preferences => ({ ...DEFAULT_PREFERENCES, ...over });

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `items-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  const source = await seedFeedSource(s);
  return { s, close, source, db };
}

async function run(s: Scoped, sourceId: string, l: ReturnType<typeof listing>, now: Date, preferences = prefs()) {
  const source = (await s.feedSource.getById(sourceId))!;
  return applyListing(s, source, l, { now, preferences });
}
const item = async (s: Scoped, sourceId: string, externalId: string) => (await s.feedItem.getBySourceExternal(sourceId, externalId))!;

describe("applyListing", () => {
  it("inserts a new entry as 'new' with first_seen_at, filter_pass, filter_failed and dedupe_hash", async () => {
    const { s, close, source } = await setup();
    try {
      const e = entry({ externalId: "a1", roleTitle: "Junior Designer" });
      const counts = await run(s, source.id, listing([e]), T0, prefs({ titlesExclude: ["junior"] }));
      expect(counts).toMatchObject({ newItems: 1, filteredOut: 1, changedItems: 0, overLimit: false });
      const row = await item(s, source.id, "a1");
      expect(row).toMatchObject({ state: "new", filterPass: false, filterFailed: ["title"], companyId: source.companyId, missingScans: 0 });
      expect(row.firstSeenAt.toISOString()).toBe(T0.toISOString());
      expect(row.dedupeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.listingHash).toBe(listingHash(e));
    } finally {
      await close();
    }
  });

  it("seen again sets last_seen_at, resets missing_scans and gone_at, keeps the state, leaves changed_at null", async () => {
    const { s, close, source } = await setup();
    try {
      const e = entry({ externalId: "a1" });
      await run(s, source.id, listing([e]), T0);
      const row = await item(s, source.id, "a1");
      await s.feedItem.update(row.id, { state: "seen", missingScans: 1, goneAt: at(1) });
      const counts = await run(s, source.id, listing([e]), at(6));
      expect(counts.changedItems).toBe(0);
      const after = await item(s, source.id, "a1");
      expect(after).toMatchObject({ state: "seen", missingScans: 0, goneAt: null, changedAt: null });
      expect(after.lastSeenAt.toISOString()).toBe(at(6).toISOString());
    } finally {
      await close();
    }
  });

  it("a different listing_hash sets changed_at, keeps state and fit_score, and reruns the filters", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1", roleTitle: "Product Designer" })]), T0);
      const row = await item(s, source.id, "a1");
      await s.feedItem.update(row.id, { state: "seen", fitScore: 82 });
      const counts = await run(s, source.id, listing([entry({ externalId: "a1", roleTitle: "Junior Product Designer" })]), at(6), prefs({ titlesExclude: ["junior"] }));
      expect(counts.changedItems).toBe(1);
      const after = await item(s, source.id, "a1");
      expect(after).toMatchObject({ state: "seen", fitScore: 82, filterPass: false, roleTitle: "Junior Product Designer" });
      expect(after.changedAt?.toISOString()).toBe(at(6).toISOString());
    } finally {
      await close();
    }
  });

  it("missing once on a complete listing sets gone_at and missing_scans 1, state unchanged", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1" }), entry({ externalId: "a2" })]), T0);
      const counts = await run(s, source.id, listing([entry({ externalId: "a2" })]), at(6));
      expect(counts).toMatchObject({ missingItems: 1, expiredItems: 0 });
      const gone = await item(s, source.id, "a1");
      expect(gone).toMatchObject({ state: "new", missingScans: 1 });
      expect(gone.goneAt?.toISOString()).toBe(at(6).toISOString());
    } finally {
      await close();
    }
  });

  it("missing twice makes a new or seen item expired and sets state_changed_at", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1" }), entry({ externalId: "a2" }), entry({ externalId: "a3" })]), T0);
      await s.feedItem.update((await item(s, source.id, "a2")).id, { state: "seen" });
      await run(s, source.id, listing([entry({ externalId: "a3" })]), at(6));
      const counts = await run(s, source.id, listing([entry({ externalId: "a3" })]), at(12));
      expect(counts.expiredItems).toBe(2);
      for (const id of ["a1", "a2"]) {
        const row = await item(s, source.id, id);
        expect(row.state).toBe("expired");
        expect(row.stateChangedAt.toISOString()).toBe(at(12).toISOString());
      }
      expect((await item(s, source.id, "a3")).state).toBe("new");
    } finally {
      await close();
    }
  });

  it("an expired item that comes back returns to new with gone_at null and missing_scans 0", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1" })]), T0);
      await run(s, source.id, listing([]), at(6));
      await run(s, source.id, listing([]), at(12));
      expect((await item(s, source.id, "a1")).state).toBe("expired");
      await run(s, source.id, listing([entry({ externalId: "a1" })]), at(18));
      const row = await item(s, source.id, "a1");
      expect(row).toMatchObject({ state: "new", goneAt: null, missingScans: 0 });
      expect(row.stateChangedAt.toISOString()).toBe(at(18).toISOString());
    } finally {
      await close();
    }
  });

  it("a dismissed item listed again stays dismissed, and one missing twice stays dismissed with gone_at set", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1" }), entry({ externalId: "a2" })]), T0);
      for (const id of ["a1", "a2"]) await s.feedItem.update((await item(s, source.id, id)).id, { state: "dismissed" });
      await run(s, source.id, listing([entry({ externalId: "a1" })]), at(6));
      await run(s, source.id, listing([entry({ externalId: "a1" })]), at(12));
      expect((await item(s, source.id, "a1")).state).toBe("dismissed");
      const gone = await item(s, source.id, "a2");
      expect(gone.state).toBe("dismissed");
      expect(gone.goneAt?.toISOString()).toBe(at(6).toISOString());
      expect(gone.missingScans).toBe(2);
    } finally {
      await close();
    }
  });

  it("nothing is counted missing when complete is false", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1" })]), T0);
      const counts = await run(s, source.id, listing([], { complete: false, partialError: "network_error" }), at(6));
      expect(counts.missingItems).toBe(0);
      expect(await item(s, source.id, "a1")).toMatchObject({ missingScans: 0, goneAt: null, state: "new" });
    } finally {
      await close();
    }
  });

  it("a 304 listing moves last_seen_at on non-expired items and counts nobody missing", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1" }), entry({ externalId: "a2" })]), T0);
      await s.feedItem.update((await item(s, source.id, "a2")).id, { state: "expired" });
      const counts = await run(s, source.id, listing([], { notModified: true }), at(6));
      expect(counts).toEqual({ newItems: 0, changedItems: 0, missingItems: 0, expiredItems: 0, filteredOut: 0, overLimit: false });
      expect((await item(s, source.id, "a1")).lastSeenAt.toISOString()).toBe(at(6).toISOString());
      expect((await item(s, source.id, "a2")).lastSeenAt.toISOString()).toBe(T0.toISOString());
      expect((await item(s, source.id, "a1")).missingScans).toBe(0);
    } finally {
      await close();
    }
  });

  describe("a saved item that goes missing", () => {
    async function savedItem(s: Scoped, sourceId: string, closeJob = false) {
      const created = await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Brand Designer", source: "feed" }, T0);
      if (!created.ok) throw new Error("job not created");
      const job = await s.opportunity.getBySlug(created.data.slug);
      if (closeJob) await s.opportunity.update(job!.id, { status: "closed", closedReason: "withdrawn", closedAt: T0 });
      const row = await seedFeedItem(s, sourceId, { externalId: "saved1", state: "saved", opportunityId: job!.id, roleTitle: "Brand Designer" });
      return { row, job: job! };
    }
    const events = async (s: Scoped, jobId: string) => (await s.event.listForOpportunity(jobId)).filter((e) => e.kind === "posting_gone");

    it("keeps saved and writes exactly one posting_gone event on its active job; a third miss writes no second", async () => {
      const { s, close, source } = await setup();
      try {
        const { row, job } = await savedItem(s, source.id);
        await run(s, source.id, listing([entry({ externalId: "other" })]), at(6));
        expect(await events(s, job.id)).toHaveLength(0);
        await run(s, source.id, listing([entry({ externalId: "other" })]), at(12));
        const written = await events(s, job.id);
        expect(written).toHaveLength(1);
        expect(written[0]!.meta).toEqual({ itemId: row.id });
        await run(s, source.id, listing([entry({ externalId: "other" })]), at(18));
        expect(await events(s, job.id)).toHaveLength(1);
        expect((await item(s, source.id, "saved1")).state).toBe("saved");
      } finally {
        await close();
      }
    });

    it("a closed job gets no event", async () => {
      const { s, close, source } = await setup();
      try {
        const { job } = await savedItem(s, source.id, true);
        await run(s, source.id, listing([]), at(6));
        await run(s, source.id, listing([]), at(12));
        expect(await events(s, job.id)).toHaveLength(0);
      } finally {
        await close();
      }
    });
  });

  describe("board dedupe", () => {
    it("an entry matching an active job's dedupe hash is born saved with opportunity_id and counts in no 'new' total", async () => {
      const { s, close, source } = await setup();
      try {
        const created = await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer", location: "Berlin, Germany" }, T0);
        if (!created.ok) throw new Error("not created");
        const job = await s.opportunity.getBySlug(created.data.slug);
        const counts = await run(s, source.id, listing([entry({ externalId: "a1" })]), T0, prefs({ titles: ["nothing matches"] }));
        expect(counts).toMatchObject({ newItems: 0, filteredOut: 0 });
        expect(await item(s, source.id, "a1")).toMatchObject({ state: "saved", opportunityId: job!.id });
      } finally {
        await close();
      }
    });

    it("an entry whose URL equals an active job's source_url is born saved", async () => {
      const { s, close, source } = await setup();
      try {
        const url = "https://boards.greenhouse.io/northwind/jobs/9999";
        const created = await createOpportunity(s, { companyName: "Other Co", roleTitle: "Totally Different", sourceUrl: url, source: "url" }, T0);
        if (!created.ok) throw new Error("not created");
        await run(s, source.id, listing([entry({ externalId: "a1", url })]), T0);
        expect(await item(s, source.id, "a1")).toMatchObject({ state: "saved" });
      } finally {
        await close();
      }
    });

    it("a closed match leaves the item new", async () => {
      const { s, close, source } = await setup();
      try {
        const created = await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer", location: "Berlin, Germany" }, T0);
        if (!created.ok) throw new Error("not created");
        const job = await s.opportunity.getBySlug(created.data.slug);
        await s.opportunity.update(job!.id, { status: "closed", closedReason: "rejected", closedAt: T0 });
        const counts = await run(s, source.id, listing([entry({ externalId: "a1" })]), T0);
        expect(counts.newItems).toBe(1);
        expect(await item(s, source.id, "a1")).toMatchObject({ state: "new", opportunityId: null });
      } finally {
        await close();
      }
    });

    it("boardMatch finds an active job by hash or link and ignores a closed one", async () => {
      const { s, close } = await setup();
      try {
        const created = await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer", sourceUrl: "https://x.test/j/1", source: "url" }, T0);
        if (!created.ok) throw new Error("not created");
        const parts = { companyName: "Northwind Traders", roleTitle: "Product Designer", location: null, url: "https://elsewhere.test/1" };
        expect((await boardMatch(s, parts))?.slug).toBe(created.data.slug);
        expect((await boardMatch(s, { ...parts, roleTitle: "Other", url: "https://x.test/j/1" }))?.slug).toBe(created.data.slug);
        expect(await boardMatch(s, { ...parts, roleTitle: "Other" })).toBeNull();
      } finally {
        await close();
      }
    });
  });

  it("at 3,000 kept items no row is inserted and overLimit is true; saved items are not counted", async () => {
    const { s, close, source, db } = await setup();
    try {
      // 2,999 kept plus 5 saved: one more fits, the next does not.
      const rows = Array.from({ length: FEED_LIMITS.itemsPerUser - 1 }, (_, n) => ({
        userId: s.userId,
        sourceId: source.id,
        externalId: `bulk-${n}`,
        url: `https://x.test/${n}`,
        companyName: "Northwind Traders",
        roleTitle: `Bulk ${n}`,
        listingHash: "0".repeat(16),
        dedupeHash: `h${n}`,
      }));
      const saved = Array.from({ length: 5 }, (_, n) => ({ ...rows[0]!, externalId: `saved-${n}`, state: "saved" as const, dedupeHash: `s${n}` }));
      const schema = await import("@/lib/db/schema");
      await db.insert(schema.feedItem).values([...rows, ...saved]);
      const counts = await run(s, source.id, listing([entry({ externalId: "n1", roleTitle: "Fits" }), entry({ externalId: "n2", roleTitle: "Does not fit" })], { complete: false }), T0);
      expect(counts).toMatchObject({ newItems: 1, overLimit: true });
      expect(await s.feedItem.getBySourceExternal(source.id, "n1")).not.toBeNull();
      expect(await s.feedItem.getBySourceExternal(source.id, "n2")).toBeNull();
    } finally {
      await close();
    }
  });

  it("filteredOut counts new entries that fail the filters", async () => {
    const { s, close, source } = await setup();
    try {
      const counts = await run(
        s,
        source.id,
        listing([entry({ roleTitle: "Intern Designer" }), entry({ roleTitle: "Junior Designer" }), entry({ roleTitle: "Staff Designer" })]),
        T0,
        prefs({ titlesExclude: ["intern", "junior"] }),
      );
      expect(counts).toMatchObject({ newItems: 3, filteredOut: 2 });
    } finally {
      await close();
    }
  });

  it("processes an externalId listed twice once", async () => {
    const { s, close, source } = await setup();
    try {
      const counts = await run(s, source.id, listing([entry({ externalId: "dup" }), entry({ externalId: "dup", roleTitle: "Other" })]), T0);
      expect(counts.newItems).toBe(1);
      expect((await s.feedItem.listBySource(source.id)).length).toBe(1);
    } finally {
      await close();
    }
  });

  it("stores posting_md only for entries that pass the filters", async () => {
    const { s, close, source } = await setup();
    try {
      await run(
        s,
        source.id,
        listing([entry({ externalId: "ok", roleTitle: "Designer", bodyMd: "Body one" }), entry({ externalId: "no", roleTitle: "Junior Designer", bodyMd: "Body two" })]),
        T0,
        prefs({ titlesExclude: ["junior"] }),
      );
      expect((await item(s, source.id, "ok")).postingMd).toBe("Body one");
      expect((await item(s, source.id, "no")).postingMd).toBeNull();
      expect((await item(s, source.id, "no")).bodyHash).toBe(bodyHash("Body two"));
    } finally {
      await close();
    }
  });

  it("a body that changes in a later listing sets changed_at", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1", bodyMd: "One" })]), T0);
      const counts = await run(s, source.id, listing([entry({ externalId: "a1", bodyMd: "Two" })]), at(6));
      expect(counts.changedItems).toBe(1);
      expect((await item(s, source.id, "a1")).changedAt?.toISOString()).toBe(at(6).toISOString());
    } finally {
      await close();
    }
  });

  it("sets company_id from a company source and leaves it null for another kind", async () => {
    const { s, close } = await setup();
    try {
      const rss = await seedFeedSource(s, { kind: "rss", url: "https://x.test/feed.xml" });
      await run(s, rss.id, listing([entry({ externalId: "r1" })]), T0);
      expect((await item(s, rss.id, "r1")).companyId).toBeNull();
    } finally {
      await close();
    }
  });

  it("never touches another user's items", async () => {
    const { s, close, source, db } = await setup();
    try {
      const other = scoped(db, (await createTestUser(db, "other-items@example.com")).id);
      const otherSource = await seedFeedSource(other);
      await seedItems(other, otherSource.id, 3);
      await run(s, source.id, listing([entry({ externalId: "a1" })]), T0);
      await run(s, source.id, listing([]), at(6));
      await run(s, source.id, listing([]), at(12));
      expect((await other.feedItem.listBySource(otherSource.id)).every((i) => i.state === "new" && i.missingScans === 0)).toBe(true);
    } finally {
      await close();
    }
  });
});

describe("applyDetail", () => {
  it("sets posting_md, body_hash, detail_fetched_at, refines location and work mode and reruns the filters", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1", location: null })]), T0, prefs({ workModes: ["remote"] }));
      const row = await item(s, source.id, "a1");
      expect(row.filterPass).toBe(true);
      await applyDetail(s, row.id, { bodyMd: "Full posting", location: "Lisbon", workMode: "onsite" }, { now: at(1), preferences: prefs({ workModes: ["remote"] }) });
      const after = await item(s, source.id, "a1");
      expect(after).toMatchObject({ postingMd: "Full posting", location: "Lisbon", workMode: "onsite", filterPass: false, filterFailed: ["work_mode"], changedAt: null });
      expect(after.bodyHash).toBe(bodyHash("Full posting"));
      expect(after.detailFetchedAt?.toISOString()).toBe(at(1).toISOString());
    } finally {
      await close();
    }
  });

  it("a second detail with a different body_hash sets changed_at; the first does not", async () => {
    const { s, close, source } = await setup();
    try {
      await run(s, source.id, listing([entry({ externalId: "a1" })]), T0);
      const row = await item(s, source.id, "a1");
      const ctx = { now: at(1), preferences: prefs() };
      await applyDetail(s, row.id, { bodyMd: "One", location: null, workMode: null }, ctx);
      expect((await item(s, source.id, "a1")).changedAt).toBeNull();
      await applyDetail(s, row.id, { bodyMd: "One", location: null, workMode: null }, { ...ctx, now: at(2) });
      expect((await item(s, source.id, "a1")).changedAt).toBeNull();
      await applyDetail(s, row.id, { bodyMd: "Two", location: null, workMode: null }, { ...ctx, now: at(3) });
      expect((await item(s, source.id, "a1")).changedAt?.toISOString()).toBe(at(3).toISOString());
    } finally {
      await close();
    }
  });
});
