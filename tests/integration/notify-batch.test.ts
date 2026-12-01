import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { seedProfile } from "../helpers/profile";
import { scoped } from "@/lib/db/scoped";
import { createInAppBatch } from "@/lib/notify/batch";
import { notifyStep } from "@/lib/feed/steps";
import { FULL_LIMITS, HOME_LIMITS, type ScheduleDeps } from "@/lib/feed/schedule";
import type { NotifyDeps } from "@/lib/notify/write";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";
import { batchTitle } from "@/lib/notify/messages";

const NOW = new Date("2026-12-01T12:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const deps: NotifyDeps = { config: { channels: [], telegram: null }, drivers: {}, now: () => NOW, appUrl: "https://app.test" };

async function setup(opts: { feed?: unknown } = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `batch-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await seedProfile(s, { preferences: DEFAULT_PREFERENCES });
  if (opts.feed) await s.profile.upsert({ feed: opts.feed });
  return { db, close, s };
}

describe("createInAppBatch", () => {
  it("one pass makes one feed_items notification titled '5 new roles at 3 companies' with href /feed", async () => {
    const { s, close } = await setup();
    try {
      const sources = [await seedFeedSource(s), await seedFeedSource(s), await seedFeedSource(s)];
      const names = ["Alpha", "Beta", "Gamma"];
      for (let n = 0; n < 5; n++) {
        await seedFeedItem(s, sources[n % 3]!.id, { companyName: names[n % 3], roleTitle: `Role ${n}`, firstSeenAt: at(n + 1), fitScore: 90 - n, fitStatus: "done" });
      }
      const batch = await createInAppBatch(s, NOW, deps);
      expect(batch).toMatchObject({ count: 5 });
      const [row] = await s.notification.listRecent(10);
      expect(row).toMatchObject({ kind: "feed_items", title: "5 new roles at 3 companies", href: "/feed", readAt: null });
      expect(row!.title).toBe(batchTitle(5, 3));
      expect(row!.body.split("\n")).toHaveLength(5);
      expect(row!.body.split("\n")[0]).toBe("Role 0 · Alpha");
      expect(row!.itemIds as string[]).toHaveLength(5);
    } finally {
      await close();
    }
  });

  it("sets notified_at on every item in the batch so none alerts twice", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      const item = await seedFeedItem(s, source.id, { firstSeenAt: at(5), fitScore: 90, fitStatus: "done" });
      await createInAppBatch(s, NOW, deps);
      expect((await s.feedItem.getById(item.id))!.notifiedAt?.toISOString()).toBe(NOW.toISOString());
      const later = new Date(NOW.getTime() + 2 * 3_600_000);
      expect(await createInAppBatch(s, later, deps)).toBeNull();
      expect(await s.notification.listRecent(10)).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("at most one new batch an hour: items found sooner wait for the next pass", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { firstSeenAt: at(5), fitScore: 90, fitStatus: "done" });
      expect(await createInAppBatch(s, NOW, deps)).not.toBeNull();
      const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
      await seedFeedItem(s, source.id, { firstSeenAt: later(10), fitScore: 90, fitStatus: "done" });
      expect(await createInAppBatch(s, later(30), deps)).toBeNull();
      expect(await createInAppBatch(s, later(61), deps)).toMatchObject({ count: 1 });
      expect(await s.notification.listRecent(10)).toHaveLength(2);
    } finally {
      await close();
    }
  });

  it("puts at most 50 item ids in a batch and leaves the rest for the next batch", async () => {
    const { s, db, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      const { feedItem } = await import("@/lib/db/schema");
      await db.insert(feedItem).values(
        Array.from({ length: 55 }, (_, n) => ({
          userId: s.userId,
          sourceId: source.id,
          externalId: `bulk-${n}`,
          url: `https://boards.greenhouse.io/northwind/jobs/${6000000 + n}`,
          companyName: "Northwind Traders",
          roleTitle: `Role ${n}`,
          listingHash: "0".repeat(16),
          dedupeHash: String(n).padStart(64, "0"),
          firstSeenAt: at(n + 1),
        })),
      );
      const batch = await createInAppBatch(s, NOW, deps);
      expect(batch?.count).toBe(50);
      expect(((await s.notification.listRecent(1))[0]!.itemIds as string[]).length).toBe(50);
      expect(await createInAppBatch(s, new Date(NOW.getTime() + 61 * 60_000), deps)).toMatchObject({ count: 5 });
    } finally {
      await close();
    }
  });

  it("AI off: tracked company items still alert; makes no batch when nothing is eligible", async () => {
    const { s, close } = await setup();
    try {
      expect(await createInAppBatch(s, NOW, deps)).toBeNull();
      const source = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { firstSeenAt: at(5) });
      expect(await createInAppBatch(s, NOW, deps)).toMatchObject({ count: 1 });
    } finally {
      await close();
    }
  });

  it("uses alerts.threshold when set, and respects trackedWithoutScore off", async () => {
    const { s, close } = await setup({ feed: { alerts: { threshold: 95, trackedWithoutScore: false } } });
    try {
      const source = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { firstSeenAt: at(5), fitScore: 90, fitStatus: "done" });
      await seedFeedItem(s, source.id, { firstSeenAt: at(6) });
      expect(await createInAppBatch(s, NOW, deps)).toBeNull();
    } finally {
      await close();
    }
  });
});

describe("notifyStep", () => {
  const ctx = (s: Awaited<ReturnType<typeof setup>>["s"], trigger: "cron" | "command" | "manual" | "home") => ({
    now: NOW,
    limits: trigger === "home" ? HOME_LIMITS : FULL_LIMITS,
    trigger,
    deps: { notify: deps, now: () => NOW, rand: () => 0, fetch: async () => ({ ok: false }) } as unknown as ScheduleDeps,
    touchedSourceIds: [],
    s,
  });

  it("the step runs for cron, command and manual passes, and not for home", async () => {
    for (const trigger of ["cron", "command", "manual", "home"] as const) {
      const { s, close } = await setup();
      try {
        const source = await seedFeedSource(s);
        await seedFeedItem(s, source.id, { firstSeenAt: at(5) });
        await notifyStep(s, ctx(s, trigger));
        expect((await s.notification.listRecent(10)).length).toBe(trigger === "home" ? 0 : 1);
      } finally {
        await close();
      }
    }
  });
});
