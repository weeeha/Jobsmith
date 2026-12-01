import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem, seedItems } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";
import { runRetention } from "@/lib/feed/retention";
import * as schema from "@/lib/db/schema";

const NOW = new Date("2026-12-01T10:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `ret-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  return { db, close, s, source: await seedFeedSource(s) };
}

describe("runRetention", () => {
  it("deletes expired and dismissed items last seen over 90 days ago and keeps new, seen and saved at any age", async () => {
    const { s, close, source } = await setup();
    try {
      for (const state of ["new", "seen", "saved", "expired", "dismissed"] as const) {
        await seedFeedItem(s, source.id, { externalId: `old-${state}`, state, lastSeenAt: daysAgo(200) });
      }
      const report = await runRetention(s, NOW);
      expect(report.deletedItems).toBe(2);
      const left = (await s.feedItem.listBySource(source.id)).map((i) => i.externalId).sort();
      expect(left).toEqual(["old-new", "old-saved", "old-seen"]);
    } finally {
      await close();
    }
  });

  it("keeps an expired item last seen 89 days ago", async () => {
    const { s, close, source } = await setup();
    try {
      await seedFeedItem(s, source.id, { externalId: "e89", state: "expired", lastSeenAt: daysAgo(89) });
      await seedFeedItem(s, source.id, { externalId: "e91", state: "expired", lastSeenAt: daysAgo(91) });
      expect((await runRetention(s, NOW)).deletedItems).toBe(1);
      expect((await s.feedItem.listBySource(source.id)).map((i) => i.externalId)).toEqual(["e89"]);
    } finally {
      await close();
    }
  });

  it("handles at most 500 rows per run", async () => {
    const { s, close, source } = await setup();
    try {
      await seedItems(s, source.id, 600, { state: "expired", lastSeenAt: daysAgo(120) });
      expect((await runRetention(s, NOW)).deletedItems).toBe(500);
      expect((await runRetention(s, NOW)).deletedItems).toBe(100);
      expect(await s.feedItem.listBySource(source.id)).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("clears posting_md on saved, expired and filtered-out items and leaves it on passing new and seen items", async () => {
    const { s, close, source } = await setup();
    try {
      const body = "Posting text";
      await seedFeedItem(s, source.id, { externalId: "new", state: "new", postingMd: body });
      await seedFeedItem(s, source.id, { externalId: "seen", state: "seen", postingMd: body });
      await seedFeedItem(s, source.id, { externalId: "saved", state: "saved", postingMd: body });
      await seedFeedItem(s, source.id, { externalId: "expired", state: "expired", postingMd: body, lastSeenAt: daysAgo(1) });
      await seedFeedItem(s, source.id, { externalId: "misses", state: "new", postingMd: body, filterPass: false });
      const report = await runRetention(s, NOW);
      expect(report.clearedBodies).toBe(3);
      const bodies = Object.fromEntries((await s.feedItem.listBySource(source.id)).map((i) => [i.externalId, i.postingMd]));
      expect(bodies).toEqual({ new: body, seen: body, saved: null, expired: null, misses: null });
    } finally {
      await close();
    }
  });

  it("deletes scan_run rows over 30 days old and keeps newer ones", async () => {
    const { s, close, source } = await setup();
    try {
      await s.scanRun.insert({ sourceId: source.id, trigger: "cron", startedAt: daysAgo(31), outcome: "ok" });
      await s.scanRun.insert({ sourceId: source.id, trigger: "cron", startedAt: daysAgo(29), outcome: "ok" });
      expect((await runRetention(s, NOW)).deletedScanRuns).toBe(1);
      expect(await s.scanRun.listForSource(source.id, 10)).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("touches only the caller's rows", async () => {
    const { s, close, db } = await setup();
    try {
      const other = scoped(db, (await createTestUser(db, "ret-other@example.com")).id);
      const otherSource = await seedFeedSource(other);
      await seedFeedItem(other, otherSource.id, { externalId: "b-old", state: "expired", lastSeenAt: daysAgo(300), postingMd: "x" });
      await other.scanRun.insert({ sourceId: otherSource.id, trigger: "cron", startedAt: daysAgo(90), outcome: "ok" });
      await runRetention(s, NOW);
      expect((await other.feedItem.listBySource(otherSource.id)).length).toBe(1);
      expect((await other.feedItem.listBySource(otherSource.id))[0]!.postingMd).toBe("x");
      expect(await other.scanRun.listForSource(otherSource.id, 10)).toHaveLength(1);
      expect((await db.select().from(schema.scanRun)).length).toBe(1);
    } finally {
      await close();
    }
  });
});
