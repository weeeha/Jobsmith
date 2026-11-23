import { describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedNotification } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";
import { eq } from "drizzle-orm";

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `notify-${Math.random().toString(36).slice(2)}@example.com`);
  return { db, close, s: scoped(db, user.id), userId: user.id };
}
const fails = async (promise: Promise<unknown>, constraint: string) => {
  await expect(promise).rejects.toMatchObject({ cause: expect.objectContaining({ constraint }) });
};

describe("notification", () => {
  it("kind is open text of at most 40 characters; Feed writes feed_items", async () => {
    const { s, close } = await setup();
    try {
      expect((await seedNotification(s, { kind: "debrief_ready" })).kind).toBe("debrief_ready");
      await fails(seedNotification(s, { kind: "k".repeat(41) }), "notification_kind_check");
      await fails(seedNotification(s, { kind: "" }), "notification_kind_check");
    } finally {
      await close();
    }
  });

  it("title over 120 characters, body over 1,000 and a bad href are rejected", async () => {
    const { s, close } = await setup();
    try {
      await fails(seedNotification(s, { title: "t".repeat(121) }), "notification_title_check");
      await fails(seedNotification(s, { body: "b".repeat(1001) }), "notification_body_check");
      await fails(seedNotification(s, { href: "feed" }), "notification_href_check");
      await fails(seedNotification(s, { href: `/${"p".repeat(300)}` }), "notification_href_check");
      expect((await seedNotification(s, { title: "t".repeat(120), body: "b".repeat(1000), href: `/${"p".repeat(299)}` })).id).toBeTruthy();
    } finally {
      await close();
    }
  });

  it("changes only through read_at: markRead once, markAllRead, unreadCount", async () => {
    const { s, close } = await setup();
    try {
      const a = await seedNotification(s);
      await seedNotification(s);
      expect(await s.notification.unreadCount()).toBe(2);
      const now = new Date("2026-12-01T10:00:00Z");
      expect(await s.notification.markRead(a.id, now)).toBe(true);
      expect(await s.notification.markRead(a.id, new Date("2026-12-02T10:00:00Z"))).toBe(false);
      expect((await s.notification.getById(a.id))!.readAt?.toISOString()).toBe(now.toISOString());
      expect(await s.notification.markAllRead(now)).toBe(1);
      expect(await s.notification.unreadCount()).toBe(0);
      expect(Object.keys(s.notification).filter((k) => /update|delete|set/i.test(k))).toEqual([]);
    } finally {
      await close();
    }
  });

  it("listRecent is newest first, listCreatedAfter oldest first, newestCreatedAt is the latest", async () => {
    const { s, close } = await setup();
    try {
      const t = (n: number) => new Date(Date.UTC(2026, 11, 1, n));
      const one = await seedNotification(s, { createdAt: t(1) });
      const two = await seedNotification(s, { createdAt: t(2) });
      const other = await seedNotification(s, { kind: "debrief_ready", createdAt: t(3) });
      expect((await s.notification.listRecent(10)).map((r) => r.id)).toEqual([other.id, two.id, one.id]);
      expect((await s.notification.listCreatedAfter(null, "feed_items")).map((r) => r.id)).toEqual([one.id, two.id]);
      expect((await s.notification.listCreatedAfter(t(1), "feed_items")).map((r) => r.id)).toEqual([two.id]);
      expect((await s.notification.newestCreatedAt())?.toISOString()).toBe(t(3).toISOString());
      expect((await s.notification.newestCreatedAt("feed_items"))?.toISOString()).toBe(t(2).toISOString());
    } finally {
      await close();
    }
  });
});

describe("notification_delivery", () => {
  it("accepts channel telegram, email, fake and kind digest, link_confirm; status sent, failed, skipped", async () => {
    const { s, close } = await setup();
    try {
      for (const channel of ["telegram", "email", "fake"] as const) {
        await s.notificationDelivery.insert({ channel, kind: "digest", status: "sent", notificationIds: [] });
      }
      await s.notificationDelivery.insert({ channel: "fake", kind: "link_confirm", status: "skipped", notificationIds: [] });
      await fails(s.notificationDelivery.insert({ channel: "sms" as never, kind: "digest", status: "sent", notificationIds: [] }), "notification_delivery_channel_check");
      await fails(s.notificationDelivery.insert({ channel: "fake", kind: "alert" as never, status: "sent", notificationIds: [] }), "notification_delivery_kind_check");
      await fails(s.notificationDelivery.insert({ channel: "fake", kind: "digest", status: "queued" as never, notificationIds: [] }), "notification_delivery_status_check");
    } finally {
      await close();
    }
  });

  it("counts failed attempts at exactly one set of batches, and deletes old rows", async () => {
    const { s, close } = await setup();
    try {
      for (let n = 0; n < 3; n++) await s.notificationDelivery.insert({ channel: "fake", kind: "digest", status: "failed", notificationIds: ["a", "b"] });
      await s.notificationDelivery.insert({ channel: "fake", kind: "digest", status: "sent", notificationIds: ["a", "b"] });
      await s.notificationDelivery.insert({ channel: "fake", kind: "digest", status: "failed", notificationIds: ["a"] });
      expect(await s.notificationDelivery.countFailedForIds("fake", ["a", "b"])).toBe(3);
      expect(await s.notificationDelivery.countFailedForIds("telegram", ["a", "b"])).toBe(0);
      expect(await s.notificationDelivery.deleteOlderThan(new Date("2100-01-01"))).toBe(5);
    } finally {
      await close();
    }
  });
});

describe("telegram_link and notify_channel", () => {
  it("telegram_link is one row per user; status is checked; chat_id is unique where set and two nulls are fine", async () => {
    const { db, s, close } = await setup();
    try {
      const other = scoped(db, (await createTestUser(db, "notify-other@example.com")).id);
      await s.telegramLink.upsert({ status: "pending", codeHash: "a".repeat(64) });
      await s.telegramLink.upsert({ status: "linked", chatId: "1001" });
      expect(await db.select().from(schema.telegramLink).where(eq(schema.telegramLink.userId, s.userId))).toHaveLength(1);
      await other.telegramLink.upsert({ status: "pending" });
      await fails(other.telegramLink.upsert({ status: "linked", chatId: "1001" }), "telegram_link_chat_id_unique");
      await fails(s.telegramLink.upsert({ status: "weird" as never }), "telegram_link_status_check");
      expect((await s.telegramLink.clearChat())).toMatchObject({ status: "unlinked", chatId: null, codeHash: null });
    } finally {
      await close();
    }
  });

  it("notify_channel is unique per user and channel, and the channel is checked", async () => {
    const { db, s, close } = await setup();
    try {
      await s.notifyChannel.upsert("fake", { sentToday: 1 });
      await s.notifyChannel.upsert("fake", { sentToday: 2 });
      expect(await s.notifyChannel.list()).toHaveLength(1);
      expect((await s.notifyChannel.get("fake"))!.sentToday).toBe(2);
      await fails(s.notifyChannel.upsert("sms" as never, {}), "notify_channel_channel_check");
      expect(await s.notifyChannel.delete("fake")).toBe(true);
      expect(await s.notifyChannel.get("fake")).toBeNull();
      void db;
    } finally {
      await close();
    }
  });

  it("deleting a user deletes all four tables' rows", async () => {
    const { db, s, userId, close } = await setup();
    try {
      await seedNotification(s);
      await s.notificationDelivery.insert({ channel: "fake", kind: "digest", status: "sent", notificationIds: [] });
      await s.telegramLink.upsert({ status: "pending" });
      await s.notifyChannel.upsert("fake", {});
      await db.delete(schema.user).where(eq(schema.user.id, userId));
      for (const table of [schema.notification, schema.notificationDelivery, schema.telegramLink, schema.notifyChannel]) {
        expect(await db.select().from(table)).toEqual([]);
      }
    } finally {
      await close();
    }
  });
});
