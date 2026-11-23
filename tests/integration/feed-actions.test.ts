import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { dismissItem, markAllSeen, markGroupSeen, markSeen, restoreItem } from "@/lib/feed/items";
import { snoozeSource, unsnoozeSource } from "@/lib/feed/sources";
import { dueSources } from "@/lib/db/system";

const NOW = new Date("2026-12-01T10:00:00Z");

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `actions-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  return { db, close, s, source: await seedFeedSource(s) };
}
const state = async (s: Scoped, id: string) => (await s.feedItem.getById(id))!.state;

describe("item actions", () => {
  it("markSeen moves new to seen and leaves seen, saved, dismissed and expired alone", async () => {
    const { s, source, close } = await setup();
    try {
      const fresh = await seedFeedItem(s, source.id);
      expect((await markSeen(s, fresh.id, NOW)).ok).toBe(true);
      expect(await state(s, fresh.id)).toBe("seen");
      for (const st of ["saved", "dismissed", "expired"] as const) {
        const row = await seedFeedItem(s, source.id, { state: st });
        await markSeen(s, row.id, NOW);
        expect(await state(s, row.id)).toBe(st);
      }
      const missing = await markSeen(s, "00000000-0000-4000-8000-000000000000", NOW);
      expect(missing.ok).toBe(false);
    } finally {
      await close();
    }
  });

  it("dismissItem moves new or seen to dismissed with state_changed_at; saved is wrong_state", async () => {
    const { s, source, close } = await setup();
    try {
      const a = await seedFeedItem(s, source.id);
      const b = await seedFeedItem(s, source.id, { state: "seen" });
      const saved = await seedFeedItem(s, source.id, { state: "saved" });
      expect((await dismissItem(s, a.id, NOW)).ok).toBe(true);
      expect((await dismissItem(s, b.id, NOW)).ok).toBe(true);
      expect((await s.feedItem.getById(a.id))!.stateChangedAt.toISOString()).toBe(NOW.toISOString());
      const refused = await dismissItem(s, saved.id, NOW);
      expect(!refused.ok && refused.code).toBe("wrong_state");
      expect(await state(s, saved.id)).toBe("saved");
    } finally {
      await close();
    }
  });

  it("dismissing a primary dismisses its duplicates in the same write, and restore brings them back", async () => {
    const { s, source, close } = await setup();
    try {
      const primary = await seedFeedItem(s, source.id);
      const twin = await seedFeedItem(s, source.id, { duplicateOfId: primary.id });
      await dismissItem(s, primary.id, NOW);
      expect(await state(s, twin.id)).toBe("dismissed");
      await restoreItem(s, primary.id, NOW);
      expect(await state(s, primary.id)).toBe("seen");
      expect(await state(s, twin.id)).toBe("seen");
    } finally {
      await close();
    }
  });

  it("restoreItem returns a dismissed item to seen and is wrong_state from new", async () => {
    const { s, source, close } = await setup();
    try {
      const dismissed = await seedFeedItem(s, source.id, { state: "dismissed" });
      const fresh = await seedFeedItem(s, source.id);
      expect((await restoreItem(s, dismissed.id, NOW)).ok).toBe(true);
      expect(await state(s, dismissed.id)).toBe("seen");
      const refused = await restoreItem(s, fresh.id, NOW);
      expect(!refused.ok && refused.code).toBe("wrong_state");
    } finally {
      await close();
    }
  });

  it("markGroupSeen marks only that company's or source's new items; markAllSeen marks every new item", async () => {
    const { s, source, close } = await setup();
    try {
      const other = await seedFeedSource(s);
      const mine = await seedFeedItem(s, source.id, { companyId: source.companyId });
      const mine2 = await seedFeedItem(s, source.id, { companyId: source.companyId });
      const theirs = await seedFeedItem(s, other.id, { companyId: other.companyId });
      expect(await markGroupSeen(s, { companyId: source.companyId! }, NOW)).toBe(2);
      expect(await state(s, mine.id)).toBe("seen");
      expect(await state(s, mine2.id)).toBe("seen");
      expect(await state(s, theirs.id)).toBe("new");
      const third = await seedFeedItem(s, other.id);
      expect(await markGroupSeen(s, { sourceId: other.id }, NOW)).toBe(2);
      expect(await state(s, third.id)).toBe("seen");
      await seedFeedItem(s, source.id);
      await seedFeedItem(s, other.id);
      expect(await markAllSeen(s, NOW)).toBe(2);
    } finally {
      await close();
    }
  });

  it("only touches the caller's items", async () => {
    const { s, source, db, close } = await setup();
    try {
      const stranger = scoped(db, (await createTestUser(db, "stranger-actions@example.com")).id);
      const item = await seedFeedItem(s, source.id);
      expect((await dismissItem(stranger, item.id, NOW)).ok).toBe(false);
      expect(await markAllSeen(stranger, NOW)).toBe(0);
      expect(await state(s, item.id)).toBe("new");
    } finally {
      await close();
    }
  });
});

describe("snooze", () => {
  it("sets snoozed_until to now plus 1, 7 or 30 days, rejects 5, and unsnooze clears it", async () => {
    const { s, source, close } = await setup();
    try {
      for (const days of [1, 7, 30]) {
        const result = await snoozeSource(s, source.id, days, NOW);
        expect(result.ok && result.data.until.toISOString()).toBe(new Date(NOW.getTime() + days * 86_400_000).toISOString());
        expect((await s.feedSource.getById(source.id))!.snoozedUntil?.getTime()).toBe(NOW.getTime() + days * 86_400_000);
      }
      const bad = await snoozeSource(s, source.id, 5, NOW);
      expect(!bad.ok && bad.code).toBe("invalid");
      expect((await unsnoozeSource(s, source.id)).ok).toBe(true);
      expect((await s.feedSource.getById(source.id))!.snoozedUntil).toBeNull();
      const gone = await snoozeSource(s, "00000000-0000-4000-8000-000000000000", 1, NOW);
      expect(!gone.ok && gone.code).toBe("not_found");
    } finally {
      await close();
    }
  });

  it("a snoozed source is not due, and a source whose snooze has passed is due again", async () => {
    const { s, source, db, close } = await setup();
    try {
      await s.feedSource.update(source.id, { nextScanAt: new Date(NOW.getTime() - 3_600_000) });
      await snoozeSource(s, source.id, 1, NOW);
      expect(await dueSources(db, NOW, 10, { userId: s.userId })).toEqual([]);
      const later = new Date(NOW.getTime() + 2 * 86_400_000);
      expect(await dueSources(db, later, 10, { userId: s.userId })).toEqual([{ userId: s.userId, sourceId: source.id }]);
    } finally {
      await close();
    }
  });
});
