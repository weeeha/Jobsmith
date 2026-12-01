import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { notify, recordDelivery, type NotifyDeps } from "@/lib/notify/write";

const NOW = new Date("2026-12-01T10:00:00Z");
const deps: NotifyDeps = { config: { channels: [], telegram: null }, drivers: {}, now: () => NOW, appUrl: "https://app.test" };
const input = { kind: "feed_items" as const, title: "2 new roles at 1 company", body: "Designer · Northwind", href: "/feed", itemIds: ["a", "b"], now: NOW };

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `write-${Math.random().toString(36).slice(2)}@example.com`);
  return { db, close, s: scoped(db, user.id) };
}

describe("notify", () => {
  it("inserts an unread notification with kind, title, body, href and item ids at the pass's time", async () => {
    const { s, close } = await setup();
    try {
      const result = await notify(s, input, deps);
      if (!result.ok) throw new Error("notify failed");
      const row = (await s.notification.getById(result.data.notificationId))!;
      expect(row).toMatchObject({ kind: "feed_items", title: input.title, body: input.body, href: "/feed", itemIds: ["a", "b"], readAt: null });
      expect(row.createdAt.toISOString()).toBe(NOW.toISOString());
    } finally {
      await close();
    }
  });

  it("clips title to 120, body to 1,000 and item ids to 50", async () => {
    const { s, close } = await setup();
    try {
      const ids = Array.from({ length: 60 }, (_, n) => String(n));
      const result = await notify(s, { ...input, title: "t".repeat(200), body: "b".repeat(2000), itemIds: ids }, deps);
      if (!result.ok) throw new Error("notify failed");
      const row = (await s.notification.getById(result.data.notificationId))!;
      expect([row.title.length, row.body.length, (row.itemIds as string[]).length]).toEqual([120, 1000, 50]);
    } finally {
      await close();
    }
  });

  it("rejects an href that does not start with a slash, an empty title and a long href", async () => {
    const { s, close } = await setup();
    try {
      for (const bad of [{ href: "https://evil.test" }, { href: "feed" }, { title: "  " }, { href: `/${"p".repeat(300)}` }]) {
        const result = await notify(s, { ...input, ...bad }, deps);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.code).toBe("invalid");
      }
      expect(await s.notification.listRecent(10)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("writes for the caller only", async () => {
    const { db, s, close } = await setup();
    try {
      const other = scoped(db, (await createTestUser(db, "write-other@example.com")).id);
      await notify(s, input, deps);
      expect(await other.notification.listRecent(10)).toEqual([]);
    } finally {
      await close();
    }
  });
});

describe("recordDelivery", () => {
  it("stores channel, kind, ids, status, attempts, error code, provider id and sent_at", async () => {
    const { s, close } = await setup();
    try {
      await recordDelivery(s, {
        channel: "telegram",
        kind: "digest",
        notificationIds: ["n1"],
        status: "failed",
        attempts: 2,
        errorCode: "notify_rate_limited",
        providerMessageId: null,
        sentAt: null,
      });
      const [row] = await s.notificationDelivery.listRecent("telegram", 5);
      expect(row).toMatchObject({ channel: "telegram", kind: "digest", notificationIds: ["n1"], status: "failed", attempts: 2, errorCode: "notify_rate_limited", providerMessageId: null, sentAt: null });
    } finally {
      await close();
    }
  });
});
