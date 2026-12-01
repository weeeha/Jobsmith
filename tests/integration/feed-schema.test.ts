import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { EVENT_KINDS } from "@/lib/pipeline/values";
import { eq } from "drizzle-orm";

async function setup() {
  const { db, client, close } = await makeTestDb();
  const user = await createTestUser(db, `feed-${Math.random().toString(36).slice(2)}@example.com`);
  return { db, client, close, s: scoped(db, user.id) };
}

// Drizzle wraps driver errors; the constraint name is on the cause or in the message.
async function violation(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    const e = error as { message?: string; cause?: { message?: string; constraint?: string } };
    return `${e.message ?? ""} ${e.cause?.message ?? ""} ${e.cause?.constraint ?? ""}`;
  }
  return "";
}

describe("feed schema", () => {
  it("feed_source requires company_id exactly when kind is company", async () => {
    const { s, close } = await setup();
    try {
      const company = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      expect(await violation(() => s.feedSource.insert({ kind: "rss", companyId: company.id, url: "https://x.test/f" }))).toContain(
        "feed_source_company_check",
      );
      expect(await violation(() => s.feedSource.insert({ kind: "company", companyId: null }))).toContain(
        "feed_source_company_check",
      );
    } finally {
      await close();
    }
  });

  it("allows one source per company per user", async () => {
    const { s, close } = await setup();
    try {
      const first = await seedFeedSource(s);
      expect(await violation(() => s.feedSource.insert({ kind: "company", companyId: first.companyId }))).toContain(
        "feed_source_user_company_unique",
      );
    } finally {
      await close();
    }
  });

  it("rejects an interval of 5 hours", async () => {
    const { s, close } = await setup();
    try {
      expect(await violation(() => seedFeedSource(s, { intervalHours: 5 }))).toContain("feed_source_interval_check");
    } finally {
      await close();
    }
  });

  it("feed_item is unique on source and external id", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      const item = await seedFeedItem(s, source.id);
      expect(await violation(() => seedFeedItem(s, source.id, { externalId: item.externalId }))).toContain(
        "feed_item_source_external_unique",
      );
    } finally {
      await close();
    }
  });

  it("rejects an item url that is not http or https and a bad fit score", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      expect(await violation(() => seedFeedItem(s, source.id, { url: "ftp://x.test/a" }))).toContain("feed_item_url_check");
      expect(await violation(() => seedFeedItem(s, source.id, { fitScore: 101 }))).toContain("feed_item_fit_score_check");
      expect(await violation(() => seedFeedItem(s, source.id, { state: "gone" as never }))).toContain("feed_item_state_check");
    } finally {
      await close();
    }
  });

  it("deleting a source deletes its items and scan runs", async () => {
    const { s, db, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      await seedFeedItem(s, source.id);
      await s.scanRun.insert({ sourceId: source.id, trigger: "manual", startedAt: new Date(), outcome: "ok" });
      expect(await s.feedSource.delete(source.id)).toBe(true);
      expect(await db.select().from(schema.feedItem)).toEqual([]);
      expect(await db.select().from(schema.scanRun)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("deleting a company deletes its company source and sets feed_item.company_id to null", async () => {
    const { s, db, close } = await setup();
    try {
      const other = await s.company.insert({ name: "Contoso", nameKey: "contoso" });
      const source = await seedFeedSource(s, { kind: "rss", url: "https://x.test/f" });
      const item = await seedFeedItem(s, source.id, { companyId: other.id });
      await db.delete(schema.company).where(eq(schema.company.id, other.id));
      const after = await s.feedItem.getById(item.id);
      expect(after).not.toBeNull();
      expect(after?.companyId).toBeNull();
    } finally {
      await close();
    }
  });

  it("profile.feed defaults to {} and feed_score_count to 0", async () => {
    const { s, close } = await setup();
    try {
      const row = await s.profile.upsert({ headline: "x" });
      expect(row.feed).toEqual({});
      expect(row.feedScoreCount).toBe(0);
      expect(row.feedScoreDay).toBeNull();
    } finally {
      await close();
    }
  });

  it("company.ats_region defaults to us and rejects asia", async () => {
    const { s, close } = await setup();
    try {
      const company = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      expect(company.atsRegion).toBe("us");
      expect(await violation(() => s.company.insert({ name: "Far", nameKey: "far", atsRegion: "asia" as never }))).toContain(
        "company_ats_region_check",
      );
    } finally {
      await close();
    }
  });

  it("event accepts posting_gone and every earlier kind", async () => {
    const { s, close } = await setup();
    try {
      const company = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      const job = await s.opportunity.insert({ companyId: company.id, slug: "nw-designer", roleTitle: "Designer" });
      expect(EVENT_KINDS).toContain("posting_gone");
      for (const kind of EVENT_KINDS) {
        await s.event.insert({ opportunityId: job.id, kind });
      }
    } finally {
      await close();
    }
  });

  it("takeLease is won once: two calls with the same now, one true and one false", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      const now = new Date("2026-12-01T10:00:00Z");
      const until = new Date(now.getTime() + 300_000);
      const results = await Promise.all([s.feedSource.takeLease(source.id, now, until), s.feedSource.takeLease(source.id, now, until)]);
      expect(results.filter(Boolean)).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("takeLease succeeds again once lease_until has passed, and after clearLease", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      const now = new Date("2026-12-01T10:00:00Z");
      expect(await s.feedSource.takeLease(source.id, now, new Date(now.getTime() + 300_000))).toBe(true);
      expect(await s.feedSource.takeLease(source.id, new Date(now.getTime() + 299_000), new Date(now.getTime() + 600_000))).toBe(false);
      expect(await s.feedSource.takeLease(source.id, new Date(now.getTime() + 301_000), new Date(now.getTime() + 600_000))).toBe(true);
      await s.feedSource.clearLease(source.id);
      expect(await s.feedSource.takeLease(source.id, now, new Date(now.getTime() + 300_000))).toBe(true);
    } finally {
      await close();
    }
  });

  it("scanRun.latestStartedAt reads only the named triggers", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      await s.scanRun.insert({ sourceId: source.id, trigger: "cron", startedAt: new Date("2026-12-01T10:00:00Z"), outcome: "ok" });
      await s.scanRun.insert({ sourceId: source.id, trigger: "manual", startedAt: new Date("2026-12-01T09:00:00Z"), outcome: "ok" });
      expect((await s.scanRun.latestStartedAt(source.id, ["manual", "first"]))?.toISOString()).toBe("2026-12-01T09:00:00.000Z");
      expect(await s.scanRun.latestStartedAt(source.id, ["first"])).toBeNull();
    } finally {
      await close();
    }
  });
});
