import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { seedProfile } from "../helpers/profile";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { loadFeed, FEED_PAGE_SIZE } from "@/lib/feed/list";
import { DEFAULT_FEED_QUERY, type FeedQuery } from "@/lib/feed/query";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

const NOW = new Date("2026-12-01T10:00:00Z");
const q = (over: Partial<FeedQuery> = {}): FeedQuery => ({ ...DEFAULT_FEED_QUERY, ...over });
const at = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

async function setup(preferences: unknown = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `list-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await seedProfile(s, { preferences });
  return { db, close, s, source: await seedFeedSource(s) };
}
const titles = async (s: Scoped, query: FeedQuery) => (await loadFeed(s, query, NOW)).groups.flatMap((g) => g.items.map((i) => i.roleTitle));

describe("loadFeed company logos", () => {
  it("rows and company groups carry the company's logo address; a company without a logo and a source group carry none", async () => {
    const { s, source, close } = await setup();
    try {
      const companyId = source.companyId!;
      await seedFeedItem(s, source.id, { companyId, roleTitle: "Designer" });
      const bare = await loadFeed(s, q(), NOW);
      expect(bare.groups[0].logoUrl).toBeNull();
      expect(bare.groups[0].items[0].companyLogoUrl).toBeNull();

      const asset = await s.asset.insert({ kind: "logo", storageKey: `u/test/logo/${"a".repeat(32)}.png`, contentType: "image/png", bytes: 10, sha256: "0".repeat(64) });
      await s.company.update(companyId, { logoAssetId: asset.id });
      const withLogo = await loadFeed(s, q(), NOW);
      expect(withLogo.groups[0].logoUrl).toBe(`/api/assets/${asset.id}`);
      expect(withLogo.groups[0].items[0].companyLogoUrl).toBe(`/api/assets/${asset.id}`);

      const bySource = await loadFeed(s, q({ group: "source" }), NOW);
      expect(bySource.groups[0].logoUrl).toBeNull();
      expect(bySource.groups[0].items[0].companyLogoUrl).toBe(`/api/assets/${asset.id}`);
    } finally {
      await close();
    }
  });
});

describe("loadFeed views", () => {
  it("review lists new and seen primary items, not duplicates; saved, dismissed and expired have their own views", async () => {
    const { s, source, close } = await setup();
    try {
      const primary = await seedFeedItem(s, source.id, { roleTitle: "A new" });
      await seedFeedItem(s, source.id, { roleTitle: "A twin", duplicateOfId: primary.id });
      await seedFeedItem(s, source.id, { roleTitle: "B seen", state: "seen" });
      await seedFeedItem(s, source.id, { roleTitle: "C saved", state: "saved" });
      await seedFeedItem(s, source.id, { roleTitle: "D dismissed", state: "dismissed" });
      await seedFeedItem(s, source.id, { roleTitle: "E expired", state: "expired" });
      expect((await titles(s, q())).sort()).toEqual(["A new", "B seen"]);
      expect(await titles(s, q({ view: "saved" }))).toEqual(["C saved"]);
      expect(await titles(s, q({ view: "dismissed" }))).toEqual(["D dismissed"]);
      expect(await titles(s, q({ view: "expired" }))).toEqual(["E expired"]);
      const page = await loadFeed(s, q(), NOW);
      expect(page.groups[0].items.find((i) => i.id === primary.id)?.alsoOn).toBe(1);
      expect(page.hasSources).toBe(true);
    } finally {
      await close();
    }
  });

  it("counts every view under the same filters, and the new roles, for the view tabs", async () => {
    const { s, source, close } = await setup();
    try {
      const primary = await seedFeedItem(s, source.id, { roleTitle: "Designer new", workMode: "remote" });
      await seedFeedItem(s, source.id, { roleTitle: "Designer twin", duplicateOfId: primary.id, workMode: "remote" });
      await seedFeedItem(s, source.id, { roleTitle: "Designer seen", state: "seen", workMode: "remote" });
      await seedFeedItem(s, source.id, { roleTitle: "Designer saved", state: "saved", workMode: "remote" });
      await seedFeedItem(s, source.id, { roleTitle: "Engineer saved", state: "saved", workMode: "onsite" });
      await seedFeedItem(s, source.id, { roleTitle: "Designer dismissed", state: "dismissed", workMode: "remote" });
      const all = await loadFeed(s, q(), NOW);
      expect(all.counts).toEqual({ review: 2, saved: 2, dismissed: 1, expired: 0 });
      expect(all.newCount).toBe(1);
      const remote = await loadFeed(s, q({ view: "saved", modes: ["remote"] }), NOW);
      expect(remote.counts).toEqual({ review: 2, saved: 1, dismissed: 1, expired: 0 });
      expect(remote.groups.flatMap((g) => g.items.map((i) => i.roleTitle))).toEqual(["Designer saved"]);
      expect((await loadFeed(s, q({ q: "engineer" }), NOW)).counts).toEqual({ review: 0, saved: 1, dismissed: 0, expired: 0 });
    } finally {
      await close();
    }
  });

  it("groups by company by default and by source on request", async () => {
    const { s, source, close } = await setup();
    try {
      const other = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { companyName: "Alpha", companyId: source.companyId });
      await seedFeedItem(s, source.id, { companyName: "Alpha", companyId: source.companyId });
      await seedFeedItem(s, other.id, { companyName: "Beta", companyId: other.companyId });
      const byCompany = await loadFeed(s, q(), NOW);
      expect(byCompany.groups.map((g) => [g.label, g.items.length]).sort()).toEqual([["Alpha", 2], ["Beta", 1]]);
      const bySource = await loadFeed(s, q({ group: "source" }), NOW);
      expect(bySource.groups).toHaveLength(2);
      expect(bySource.groups.every((g) => g.kind === "source" && g.sourceId !== null)).toBe(true);
    } finally {
      await close();
    }
  });

  it("groups sort by their best item, and inside a group scored items by score then newest first", async () => {
    const { s, source, close } = await setup();
    try {
      const other = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { companyName: "Low", roleTitle: "low-a", fitScore: 50, fitStatus: "done", firstSeenAt: at(5) });
      await seedFeedItem(s, other.id, { companyName: "High", roleTitle: "high-unscored-new", firstSeenAt: at(1) });
      await seedFeedItem(s, other.id, { companyName: "High", roleTitle: "high-scored", fitScore: 90, fitStatus: "done", firstSeenAt: at(30) });
      await seedFeedItem(s, other.id, { companyName: "High", roleTitle: "high-unscored-old", firstSeenAt: at(20) });
      const page = await loadFeed(s, q(), NOW);
      expect(page.groups.map((g) => g.label)).toEqual(["High", "Low"]);
      expect(page.groups[0].items.map((i) => i.roleTitle)).toEqual(["high-scored", "high-unscored-new", "high-unscored-old"]);
    } finally {
      await close();
    }
  });
});

describe("loadFeed filters", () => {
  it("min 40 hides lower and unscored items; min threshold uses the preferences threshold", async () => {
    const { s, source, close } = await setup({ ...DEFAULT_PREFERENCES, scoreThreshold: 80 });
    try {
      await seedFeedItem(s, source.id, { roleTitle: "none" });
      await seedFeedItem(s, source.id, { roleTitle: "s30", fitScore: 30, fitStatus: "done" });
      await seedFeedItem(s, source.id, { roleTitle: "s50", fitScore: 50, fitStatus: "done" });
      await seedFeedItem(s, source.id, { roleTitle: "s85", fitScore: 85, fitStatus: "done" });
      expect((await titles(s, q({ min: "40" }))).sort()).toEqual(["s50", "s85"]);
      expect(await titles(s, q({ min: "threshold" }))).toEqual(["s85"]);
      expect((await loadFeed(s, q(), NOW)).threshold).toBe(80);
    } finally {
      await close();
    }
  });

  it("hides jobs that miss the filters, recomputed from the current preferences; misses=show lists them with the failed names", async () => {
    const { s, source, close } = await setup({ ...DEFAULT_PREFERENCES, titlesExclude: ["junior"] });
    try {
      // Stored as passing, but today's preferences fail it.
      await seedFeedItem(s, source.id, { roleTitle: "Junior Designer", filterPass: true });
      await seedFeedItem(s, source.id, { roleTitle: "Senior Designer" });
      expect(await titles(s, q())).toEqual(["Senior Designer"]);
      const shown = await loadFeed(s, q({ misses: "show" }), NOW);
      const junior = shown.groups.flatMap((g) => g.items).find((i) => i.roleTitle === "Junior Designer")!;
      expect(junior.misses).toEqual(["title"]);
      expect(shown.total).toBe(2);
    } finally {
      await close();
    }
  });

  it("filters by source, work mode and a case-insensitive search over title and company", async () => {
    const { s, source, close } = await setup();
    try {
      const other = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { roleTitle: "Design Lead", companyName: "Alpha", workMode: "remote" });
      await seedFeedItem(s, source.id, { roleTitle: "Researcher", companyName: "Alpha", workMode: "onsite" });
      await seedFeedItem(s, other.id, { roleTitle: "Design Ops", companyName: "Beta", workMode: "remote" });
      expect((await titles(s, q({ sources: [other.id] })))).toEqual(["Design Ops"]);
      expect((await titles(s, q({ modes: ["onsite"] })))).toEqual(["Researcher"]);
      expect((await titles(s, q({ q: "DESIGN" }))).sort()).toEqual(["Design Lead", "Design Ops"]);
      expect((await titles(s, q({ q: "beta" })))).toEqual(["Design Ops"]);
    } finally {
      await close();
    }
  });

  it("a snoozed source's group shows its snoozed_until, and another user's items never appear", async () => {
    const { s, source, db, close } = await setup();
    try {
      const until = new Date(NOW.getTime() + 86_400_000);
      await s.feedSource.update(source.id, { snoozedUntil: until });
      await seedFeedItem(s, source.id, { companyName: "Alpha" });
      const stranger = scoped(db, (await createTestUser(db, "list-stranger@example.com")).id);
      const theirs = await seedFeedSource(stranger);
      await seedFeedItem(stranger, theirs.id, { roleTitle: "Theirs" });
      const page = await loadFeed(s, q(), NOW);
      expect(page.groups).toHaveLength(1);
      expect(page.groups[0].snoozedUntil?.toISOString()).toBe(until.toISOString());
      expect(page.groups[0].items.map((i) => i.roleTitle)).not.toContain("Theirs");
    } finally {
      await close();
    }
  });

  it("each item carries its fit band and the band's words", async () => {
    const { s, source, close } = await setup({ ...DEFAULT_PREFERENCES, scoreThreshold: 70 });
    try {
      await seedFeedItem(s, source.id, { roleTitle: "good", fitScore: 75, fitStatus: "done" });
      await seedFeedItem(s, source.id, { roleTitle: "mixed", fitScore: 60, fitStatus: "done" });
      await seedFeedItem(s, source.id, { roleTitle: "weak", fitScore: 10, fitStatus: "done" });
      const items = (await loadFeed(s, q(), NOW)).groups.flatMap((g) => g.items);
      const by = Object.fromEntries(items.map((i) => [i.roleTitle, [i.band, i.bandWords]]));
      expect(by).toEqual({ good: ["good", "Good fit"], mixed: ["mixed", "Mixed"], weak: ["weak", "Weak fit"] });
    } finally {
      await close();
    }
  });
});

describe("loadFeed paging", () => {
  it("renders 200 items and returns nextCursor, then the next 200 from the cursor", async () => {
    const { s, source, db, close } = await setup();
    try {
      const rows = Array.from({ length: 450 }, (_, n) => ({
        userId: s.userId,
        sourceId: source.id,
        externalId: `bulk-${String(n).padStart(4, "0")}`,
        url: `https://boards.greenhouse.io/northwind/jobs/${5000000 + n}`,
        companyName: "Northwind Traders",
        roleTitle: `Role ${String(n).padStart(4, "0")}`,
        listingHash: "0".repeat(16),
        dedupeHash: String(n).padStart(64, "0"),
        firstSeenAt: at(n),
      }));
      const { feedItem } = await import("@/lib/db/schema");
      await db.insert(feedItem).values(rows);
      const first = await loadFeed(s, q(), NOW);
      expect([first.total, first.shown, first.nextCursor]).toEqual([450, FEED_PAGE_SIZE, 200]);
      const second = await loadFeed(s, q({ cursor: 200 }), NOW);
      expect([second.shown, second.nextCursor]).toEqual([200, 400]);
      const third = await loadFeed(s, q({ cursor: 400 }), NOW);
      expect([third.shown, third.nextCursor]).toEqual([50, null]);
      const seen = new Set([first, second, third].flatMap((p) => p.groups.flatMap((g) => g.items.map((i) => i.id))));
      expect(seen.size).toBe(450);
    } finally {
      await close();
    }
  });
});
