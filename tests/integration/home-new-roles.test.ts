import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { seedProfile } from "../helpers/profile";
import { scoped } from "@/lib/db/scoped";
import { loadNewRoles } from "@/lib/attention/new-roles";
import { loadHome } from "@/lib/attention/load";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

const NOW = new Date("2026-12-01T10:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

async function setup(preferences: unknown = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `home-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await seedProfile(s, { preferences });
  return { db, close, s };
}
const prefs = DEFAULT_PREFERENCES;

describe("loadNewRoles", () => {
  it("is null when the user has no source", async () => {
    const { s, close } = await setup();
    try {
      expect(await loadNewRoles(s, NOW, prefs)).toBeNull();
      expect((await loadHome(s, NOW)).newRoles).toBeNull();
    } finally {
      await close();
    }
  });

  it("lists up to 5 new primary items that pass the filters; total counts every one", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      for (let n = 0; n < 8; n++) await seedFeedItem(s, source.id, { roleTitle: `Role ${n}`, firstSeenAt: at(n) });
      const card = (await loadNewRoles(s, NOW, prefs))!;
      expect(card.items).toHaveLength(5);
      expect(card.total).toBe(8);
      expect(card.items.map((i) => i.roleTitle)).toEqual(["Role 0", "Role 1", "Role 2", "Role 3", "Role 4"]);
    } finally {
      await close();
    }
  });

  it("orders scored before unscored, higher score first, then newest", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { roleTitle: "unscored-new", firstSeenAt: at(1) });
      await seedFeedItem(s, source.id, { roleTitle: "s60", fitScore: 60, fitStatus: "done", firstSeenAt: at(50) });
      await seedFeedItem(s, source.id, { roleTitle: "s90", fitScore: 90, fitStatus: "done", firstSeenAt: at(60) });
      await seedFeedItem(s, source.id, { roleTitle: "unscored-old", firstSeenAt: at(30) });
      const card = (await loadNewRoles(s, NOW, prefs))!;
      expect(card.items.map((i) => i.roleTitle)).toEqual(["s90", "s60", "unscored-new", "unscored-old"]);
      expect(card.items[0]).toMatchObject({ band: "good", bandWords: "Good fit" });
    } finally {
      await close();
    }
  });

  it("skips snoozed sources, seen items, duplicates and misses", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      const snoozed = await seedFeedSource(s);
      await s.feedSource.update(snoozed.id, { snoozedUntil: new Date(NOW.getTime() + 86_400_000) });
      const keep = await seedFeedItem(s, source.id, { roleTitle: "Keep" });
      await seedFeedItem(s, source.id, { roleTitle: "Seen", state: "seen" });
      await seedFeedItem(s, source.id, { roleTitle: "Twin", duplicateOfId: keep.id });
      await seedFeedItem(s, source.id, { roleTitle: "Junior Miss" });
      await seedFeedItem(s, snoozed.id, { roleTitle: "Snoozed" });
      const card = (await loadNewRoles(s, NOW, { ...prefs, titlesExclude: ["junior"] }))!;
      expect(card.items.map((i) => i.roleTitle)).toEqual(["Keep"]);
      expect(card.total).toBe(1);
    } finally {
      await close();
    }
  });

  it("lastCheck is the newest last_scan_at, and nothing new still returns the card", async () => {
    const { s, close } = await setup();
    try {
      const a = await seedFeedSource(s);
      const b = await seedFeedSource(s);
      await s.feedSource.update(a.id, { lastScanAt: at(120) });
      await s.feedSource.update(b.id, { lastScanAt: at(10) });
      const card = (await loadNewRoles(s, NOW, prefs))!;
      expect(card.items).toEqual([]);
      expect(card.lastCheck?.toISOString()).toBe(at(10).toISOString());
    } finally {
      await close();
    }
  });
});
