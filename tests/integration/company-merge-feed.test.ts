import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { mergeCompanies, previewMerge } from "@/lib/companies/merge";
import { feedMergePort } from "@/lib/companies/merge-feed";
import * as feedSources from "@/lib/feed/sources";
import * as feedItems from "@/lib/feed/items";
import { expectOk } from "../helpers/result";

const NOW = new Date("2026-11-29T12:00:00.000Z");

afterEach(() => vi.restoreAllMocks());

async function setup() {
  const { db, close } = await makeTestDb();
  const s = scoped(db, (await createTestUser(db, `mfeed-${crypto.randomUUID()}@example.com`)).id);
  return { close, s };
}

// Fictional companies only. "Labs" merges into "Northwind".
async function tracked(s: Scoped, name: string, nameKey: string, org: string) {
  const company = await s.company.insert({ name, nameKey, tracked: true, atsKind: "greenhouse", atsOrg: org });
  const source = await seedFeedSource(s, { companyId: company.id });
  return { company, source };
}

async function untracked(s: Scoped, name: string, nameKey: string) {
  return s.company.insert({ name, nameKey });
}

const merge = (s: Scoped, sourceId: string, targetId: string) => mergeCompanies(s, { sourceId, targetId }, { now: NOW });

describe("the feed side of a company merge", () => {
  it("only the source company has a feed_source: it moves to the target, which becomes tracked, and every feed_item.company_id moves to the target", async () => {
    const { s, close } = await setup();
    try {
      const labs = await tracked(s, "Northwind Labs", "northwindlabs", "nwlabs");
      const nw = await untracked(s, "Northwind", "northwind");
      const items = [
        await seedFeedItem(s, labs.source.id, { companyId: labs.company.id }),
        await seedFeedItem(s, labs.source.id, { companyId: labs.company.id, state: "saved" }),
      ];
      const result = expectOk(await merge(s, labs.company.id, nw.id));
      expect(result.counts.feedItems).toBe(2);
      expect((await s.feedSource.getById(labs.source.id))?.companyId).toBe(nw.id);
      expect(await s.company.getById(nw.id)).toMatchObject({ tracked: true, atsKind: "greenhouse", atsOrg: "nwlabs" });
      for (const item of items) expect((await s.feedItem.getById(item.id))?.companyId).toBe(nw.id);
    } finally {
      await close();
    }
  });

  it("move_source carries the tracked board: the source's careers link and ATS fields replace the target's, so the moved source keeps reading the same board", async () => {
    const { s, close } = await setup();
    try {
      const labs = await tracked(s, "Northwind Labs", "northwindlabs", "nwlabs");
      const nw = await s.company.insert({ name: "Northwind", nameKey: "northwind", atsKind: "lever", atsOrg: "northwind", atsRegion: "eu" });
      expectOk(await merge(s, labs.company.id, nw.id));
      expect(await s.company.getById(nw.id)).toMatchObject({ atsKind: "greenhouse", atsOrg: "nwlabs", atsRegion: "us", tracked: true });
    } finally {
      await close();
    }
  });

  it("both have a feed_source: the target's stays; the source's 'saved' and 'dismissed' items move to it unless an item with the same external id is already there; the source's source is removed with its other items and scan runs", async () => {
    const { s, close } = await setup();
    try {
      const labs = await tracked(s, "Northwind Labs", "northwindlabs", "nwlabs");
      const nw = await tracked(s, "Northwind", "northwind", "northwind");
      const saved = await seedFeedItem(s, labs.source.id, { companyId: labs.company.id, state: "saved" });
      const dismissed = await seedFeedItem(s, labs.source.id, { companyId: labs.company.id, state: "dismissed" });
      const fresh = await seedFeedItem(s, labs.source.id, { companyId: labs.company.id, state: "new" });
      await s.scanRun.insert({ sourceId: labs.source.id, trigger: "cron", outcome: "ok", startedAt: NOW, endedAt: NOW });
      const result = expectOk(await merge(s, labs.company.id, nw.company.id));
      expect(result.counts.feedItems).toBe(2);
      expect(await s.feedSource.getById(labs.source.id)).toBeNull();
      expect((await s.feedSource.getById(nw.source.id))?.companyId).toBe(nw.company.id);
      for (const item of [saved, dismissed]) {
        expect(await s.feedItem.getById(item.id)).toMatchObject({ sourceId: nw.source.id, companyId: nw.company.id });
      }
      expect(await s.feedItem.getById(fresh.id)).toBeNull();
      expect((await s.scanRun.listAll()).filter((r) => r.sourceId === labs.source.id)).toEqual([]);
      expect(await s.company.getById(nw.company.id)).toMatchObject({ tracked: true, atsOrg: "northwind" });
    } finally {
      await close();
    }
  });

  it("both tracked and sharing an external id: the source's saved item with external id 'gh-123' is not moved because the target's source already has 'gh-123'; no unique violation on feed_item_source_external_unique; the target's copy keeps its state", async () => {
    const { s, close } = await setup();
    try {
      const labs = await tracked(s, "Northwind Labs", "northwindlabs", "nwlabs");
      const nw = await tracked(s, "Northwind", "northwind", "northwind");
      await seedFeedItem(s, labs.source.id, { companyId: labs.company.id, state: "saved", externalId: "gh-123" });
      const targetCopy = await seedFeedItem(s, nw.source.id, { companyId: nw.company.id, state: "new", externalId: "gh-123" });
      const result = expectOk(await merge(s, labs.company.id, nw.company.id));
      expect(result.counts.feedItems).toBe(0);
      expect((await s.feedItem.listBySource(nw.source.id)).map((i) => [i.externalId, i.state])).toEqual([["gh-123", "new"]]);
      expect((await s.feedItem.getById(targetCopy.id))?.state).toBe("new");
    } finally {
      await close();
    }
  });

  it("only the target has a source: nothing moves except items whose company_id was the source's (none), and the target stays tracked", async () => {
    const { s, close } = await setup();
    try {
      const labs = await untracked(s, "Northwind Labs", "northwindlabs");
      const nw = await tracked(s, "Northwind", "northwind", "northwind");
      const item = await seedFeedItem(s, nw.source.id, { companyId: nw.company.id });
      const result = expectOk(await merge(s, labs.id, nw.company.id));
      expect(result.counts.feedItems).toBe(0);
      expect((await s.feedItem.getById(item.id))?.companyId).toBe(nw.company.id);
      expect((await s.company.getById(nw.company.id))?.tracked).toBe(true);
    } finally {
      await close();
    }
  });

  it("neither has one: apply returns movedItems 0 and writes nothing", async () => {
    const { s, close } = await setup();
    try {
      const labs = await untracked(s, "Northwind Labs", "northwindlabs");
      const nw = await untracked(s, "Northwind", "northwind");
      const spy = vi.spyOn(feedItems, "moveItemsToCompany");
      const moved = await s.transaction((tx) => feedMergePort.apply(tx, "none", { sourceId: labs.id, targetId: nw.id }));
      expect(moved).toEqual({ movedItems: 0 });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(await s.feedItem.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("inspect counts the items that will move so previewMerge says 'Its 2 tracked roles move too.'", async () => {
    const { s, close } = await setup();
    try {
      const labs = await tracked(s, "Northwind Labs", "northwindlabs", "nwlabs");
      const nw = await untracked(s, "Northwind", "northwind");
      await seedFeedItem(s, labs.source.id, { companyId: labs.company.id });
      await seedFeedItem(s, labs.source.id, { companyId: labs.company.id });
      const preview = expectOk(await previewMerge(s, { sourceId: labs.company.id, targetId: nw.id }, feedMergePort));
      expect(preview.sentence).toBe("Moves nothing. Northwind Labs becomes an alias. Its 2 tracked roles move too.");
      expect(preview.counts.feedItems).toBe(2);
    } finally {
      await close();
    }
  });

  it("the writes go through lib/feed/sources.ts and lib/feed/items.ts (a spy on each), never through direct table writes in lib/companies", async () => {
    const { s, close } = await setup();
    try {
      const labs = await tracked(s, "Northwind Labs", "northwindlabs", "nwlabs");
      const nw = await tracked(s, "Northwind", "northwind", "northwind");
      await seedFeedItem(s, labs.source.id, { companyId: labs.company.id, state: "saved" });
      const kept = vi.spyOn(feedItems, "moveKeptItemsToSource");
      const removed = vi.spyOn(feedSources, "removeSource");
      expectOk(await merge(s, labs.company.id, nw.company.id));
      expect(kept).toHaveBeenCalledTimes(1);
      expect(removed).toHaveBeenCalledTimes(1);
    } finally {
      await close();
    }
  });
});
