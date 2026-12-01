import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource } from "../helpers/feed";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { dueSources } from "@/lib/db/system";
import type { Db } from "@/lib/db/client";

const NOW = new Date("2026-12-01T10:00:00Z");
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

async function user(db: Db, name: string): Promise<Scoped> {
  return scoped(db, (await createTestUser(db, `${name}-${Math.random().toString(36).slice(2)}@example.com`)).id);
}

describe("dueSources", () => {
  it("returns (userId, sourceId) pairs only", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const source = await seedFeedSource(a, { nextScanAt: minutes(-5) });
      const rows = await dueSources(db, NOW, 10);
      expect(rows).toEqual([{ userId: a.userId, sourceId: source.id }]);
      expect(Object.keys(rows[0]!).sort()).toEqual(["sourceId", "userId"]);
    } finally {
      await close();
    }
  });

  it("skips disabled, snoozed, unsupported, leased and not-yet-due sources", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const due = minutes(-5);
      const good = await seedFeedSource(a, { nextScanAt: due });
      await seedFeedSource(a, { nextScanAt: due, enabled: false });
      await seedFeedSource(a, { nextScanAt: due, snoozedUntil: minutes(60) });
      await seedFeedSource(a, { nextScanAt: due, health: "unsupported" });
      await seedFeedSource(a, { nextScanAt: due, leaseUntil: minutes(3) });
      await seedFeedSource(a, { nextScanAt: minutes(1) });
      const expiredSnooze = await seedFeedSource(a, { nextScanAt: due, snoozedUntil: minutes(-1) });
      const expiredLease = await seedFeedSource(a, { nextScanAt: due, leaseUntil: minutes(-1) });
      const ids = (await dueSources(db, NOW, 50)).map((r) => r.sourceId).sort();
      expect(ids).toEqual([good.id, expiredSnooze.id, expiredLease.id].sort());
    } finally {
      await close();
    }
  });

  it("orders oldest next_scan_at first", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const newer = await seedFeedSource(a, { nextScanAt: minutes(-10) });
      const oldest = await seedFeedSource(a, { nextScanAt: minutes(-90) });
      const middle = await seedFeedSource(a, { nextScanAt: minutes(-30) });
      expect((await dueSources(db, NOW, 10)).map((r) => r.sourceId)).toEqual([oldest.id, middle.id, newer.id]);
    } finally {
      await close();
    }
  });

  it("returns at most 20 per user and interleaves users", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const b = await user(db, "b");
      for (let i = 0; i < 25; i += 1) await seedFeedSource(a, { nextScanAt: minutes(-200 + i) });
      for (let i = 0; i < 3; i += 1) await seedFeedSource(b, { nextScanAt: minutes(-100 + i) });
      const rows = await dueSources(db, NOW, 100);
      expect(rows.filter((r) => r.userId === a.userId)).toHaveLength(20);
      expect(rows.filter((r) => r.userId === b.userId)).toHaveLength(3);
      const aFourth = rows.map((r) => r.userId).indexOf(a.userId, 0);
      const positionsA = rows.flatMap((r, i) => (r.userId === a.userId ? [i] : []));
      const positionsB = rows.flatMap((r, i) => (r.userId === b.userId ? [i] : []));
      expect(aFourth).toBe(positionsA[0]);
      expect(positionsB[2]!).toBeLessThan(positionsA[3]!);
    } finally {
      await close();
    }
  });

  it("honors the total limit, the per-user option and the userId filter", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await user(db, "a");
      const b = await user(db, "b");
      for (let i = 0; i < 4; i += 1) {
        await seedFeedSource(a, { nextScanAt: minutes(-50 + i) });
        await seedFeedSource(b, { nextScanAt: minutes(-40 + i) });
      }
      expect(await dueSources(db, NOW, 5)).toHaveLength(5);
      expect(await dueSources(db, NOW, 100, { perUser: 2 })).toHaveLength(4);
      const onlyB = await dueSources(db, NOW, 100, { userId: b.userId });
      expect(onlyB).toHaveLength(4);
      expect(onlyB.every((r) => r.userId === b.userId)).toBe(true);
    } finally {
      await close();
    }
  });
});
