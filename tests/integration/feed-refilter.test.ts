import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";
import { refilterOpenItems } from "@/lib/feed/refilter";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

const NOW = new Date("2026-12-01T10:00:00Z");

describe("refilterOpenItems", () => {
  it("reruns the filters over new and seen items when preferences change", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "refilter@example.com")).id);
      const source = await seedFeedSource(s);
      const junior = await seedFeedItem(s, source.id, { roleTitle: "Junior Designer" });
      const senior = await seedFeedItem(s, source.id, { roleTitle: "Senior Designer", state: "seen" });
      const out = await refilterOpenItems(s, { ...DEFAULT_PREFERENCES, titlesExclude: ["junior"] }, NOW);
      expect(out.updated).toBe(1);
      expect(await s.feedItem.getById(junior.id)).toMatchObject({ filterPass: false, filterFailed: ["title"] });
      expect(await s.feedItem.getById(senior.id)).toMatchObject({ filterPass: true, filterFailed: [] });
      // The exclusion is lifted: the item flips back.
      const back = await refilterOpenItems(s, { ...DEFAULT_PREFERENCES, titlesExclude: [] }, NOW);
      expect(back.updated).toBe(1);
      expect(await s.feedItem.getById(junior.id)).toMatchObject({ filterPass: true, filterFailed: [] });
    } finally {
      await close();
    }
  });

  it("leaves saved, dismissed and expired items alone and touches only the caller's items", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "refilter-a@example.com")).id);
      const other = scoped(db, (await createTestUser(db, "refilter-b@example.com")).id);
      const source = await seedFeedSource(s);
      const otherSource = await seedFeedSource(other);
      const rows = [];
      for (const state of ["saved", "dismissed", "expired"] as const) rows.push(await seedFeedItem(s, source.id, { roleTitle: "Junior Designer", state }));
      const theirs = await seedFeedItem(other, otherSource.id, { roleTitle: "Junior Designer" });
      const out = await refilterOpenItems(s, { ...DEFAULT_PREFERENCES, titlesExclude: ["junior"] }, NOW);
      expect(out.updated).toBe(0);
      for (const row of rows) expect((await s.feedItem.getById(row.id))!.filterPass).toBe(true);
      expect((await other.feedItem.getById(theirs.id))!.filterPass).toBe(true);
    } finally {
      await close();
    }
  });
});
