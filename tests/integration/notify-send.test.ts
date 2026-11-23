import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem, seedNotification } from "../helpers/feed";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createFakeChannel } from "@/lib/notify/channels/fake";
import type { ChannelDriver, ChannelSendResult } from "@/lib/notify/channels/driver";
import { syncNotifyChannels } from "@/lib/notify/channel-state";
import { deliverAsFound, sendDigests } from "@/lib/notify/digest";
import { parseFeedSettings } from "@/lib/feed/settings";
import { dueDigests } from "@/lib/db/system";
import { runRetention } from "@/lib/feed/retention";
import type { NotifyChannelName } from "@/lib/notify/values";
import type { NotifyDeps } from "@/lib/notify/write";

const T0 = new Date("2026-12-01T08:00:00Z");
const at = (hours: number) => new Date(T0.getTime() + hours * 3_600_000);

type Script = (n: number) => ChannelSendResult;
function scripted(channel: NotifyChannelName, script: Script = () => ({ ok: true, data: { providerId: "p" } })) {
  const calls: { text: string; chatId?: string; email?: string }[] = [];
  const driver: ChannelDriver = {
    channel,
    async send(target, message) {
      calls.push({ text: message.text, chatId: target.chatId, email: target.email });
      return script(calls.length);
    },
  };
  return { driver, calls };
}

async function world(opts: { feed?: Record<string, unknown>; configured?: NotifyChannelName[]; timezone?: string; now?: Date } = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `send-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await s.profile.upsert({ timezone: opts.timezone ?? "UTC", feed: { alerts: { quietHours: null, ...(opts.feed ?? {}) } } });
  await s.telegramLink.upsert({ status: "linked", chatId: "4242", linkedAt: T0 });
  const source = await seedFeedSource(s);
  const configured = opts.configured ?? (["fake"] as NotifyChannelName[]);
  const sync = async (now: Date) => {
    const settings = parseFeedSettings((await s.profile.get())!.feed);
    await syncNotifyChannels(s, { settings, telegramLinked: true, configured, timeZone: opts.timezone ?? "UTC", now });
  };
  await sync(opts.now ?? T0);
  return { db, close, s, source, sync };
}

const deps = (drivers: NotifyDeps["drivers"], now: Date): NotifyDeps => ({ config: { channels: [], telegram: null }, drivers, now: () => now, appUrl: "https://app.test" });

// One batch holding one fresh item.
async function batch(s: Scoped, sourceId: string, createdAt: Date, title: string, itemOver: Parameters<typeof seedFeedItem>[2] = {}) {
  const item = await seedFeedItem(s, sourceId, { roleTitle: title, firstSeenAt: createdAt, ...itemOver });
  const note = await seedNotification(s, { itemIds: [item.id], createdAt });
  return { item, note };
}

describe("sendDigests", () => {
  it("sends one message that covers every batch after sent_through, moves sent_through, and a second pass sends nothing", async () => {
    const { db, s, source, close } = await world();
    try {
      const fake = createFakeChannel();
      await batch(s, source.id, at(1), "First role");
      const second = await batch(s, source.id, at(2), "Second role");
      const now = at(10);
      const report = await sendDigests(db, now, deps({ fake }, now));
      expect(report).toEqual({ sent: 1, skipped: 0, failed: 0 });
      expect(fake.sent).toHaveLength(1);
      expect(fake.sent[0]!.message.text).toContain("Jobsmith: 2 new roles");
      expect(fake.sent[0]!.target.chatId).toBe("4242");
      const row = (await s.notifyChannel.get("fake"))!;
      expect(row.sentThrough?.toISOString()).toBe(second.note.createdAt.toISOString());
      expect(row.lastSentAt?.toISOString()).toBe(now.toISOString());
      expect(row.nextDigestAt!.getTime()).toBeGreaterThan(now.getTime());
      // Nothing is due now, and a forced second pass finds no batch.
      expect(await sendDigests(db, now, deps({ fake }, now))).toEqual({ sent: 0, skipped: 0, failed: 0 });
      await s.notifyChannel.upsert("fake", { nextDigestAt: new Date(now.getTime() - 1000) });
      await sendDigests(db, now, deps({ fake }, now));
      expect(fake.sent).toHaveLength(1);
      // A batch created after sent_through goes in the next send.
      await batch(s, source.id, at(11), "Third role");
      await s.notifyChannel.upsert("fake", { nextDigestAt: new Date(now.getTime() - 1000) });
      const later = at(12);
      await sendDigests(db, later, deps({ fake }, later));
      expect(fake.sent).toHaveLength(2);
      expect(fake.sent[1]!.message.text).toContain("Jobsmith: 1 new role");
    } finally {
      await close();
    }
  });

  it("leaves out items no longer new or seen; a digest with no items is recorded skipped and still moves sent_through", async () => {
    const { db, s, source, close } = await world();
    try {
      const fake = createFakeChannel();
      const kept = await batch(s, source.id, at(1), "Kept");
      const gone = await batch(s, source.id, at(2), "Dismissed later");
      await s.feedItem.update(gone.item.id, { state: "dismissed" });
      const now = at(10);
      await sendDigests(db, now, deps({ fake }, now));
      expect(fake.sent[0]!.message.text).toContain("Kept");
      expect(fake.sent[0]!.message.text).not.toContain("Dismissed later");
      expect(fake.sent[0]!.message.text).toContain("Jobsmith: 1 new role");

      const only = await batch(s, source.id, at(11), "Only one");
      await s.feedItem.update(only.item.id, { state: "saved" });
      await s.notifyChannel.upsert("fake", { nextDigestAt: new Date(now.getTime() - 1000) });
      const later = at(12);
      expect(await sendDigests(db, later, deps({ fake }, later))).toEqual({ sent: 0, skipped: 1, failed: 0 });
      expect(fake.sent).toHaveLength(1);
      const [delivery] = await s.notificationDelivery.listRecent("fake", 1);
      expect(delivery).toMatchObject({ status: "skipped", kind: "digest" });
      expect((await s.notifyChannel.get("fake"))!.sentThrough?.toISOString()).toBe(only.note.createdAt.toISOString());
      void kept;
    } finally {
      await close();
    }
  });

  it("a Telegram channel in as-found mode and an email channel in digest mode each send every batch exactly once", async () => {
    const { db, s, source, sync, close } = await world({ feed: { telegramMode: "as_found", emailMode: "digest", digestHours: [12] }, configured: ["fake", "email"] });
    try {
      const fake = createFakeChannel();
      const email = scripted("email");
      const all: string[] = [];
      for (const [hours, title] of [[1, "A"], [2, "B"], [5, "C"]] as const) {
        const made = await batch(s, source.id, at(hours), title);
        all.push(made.item.id);
        const now = at(hours);
        await deliverAsFound(s, now, deps({ fake, email: email.driver }, now));
      }
      // Telegram (fake) got each batch as found, once each.
      expect(fake.sent.map((m) => m.message.text.split("\n")[0])).toEqual(["Jobsmith: 1 new role", "Jobsmith: 1 new role", "Jobsmith: 1 new role"]);
      expect(fake.sent.flatMap((m) => ["A", "B", "C"].filter((t) => m.message.text.includes(`${t} ·`)))).toEqual(["A", "B", "C"]);
      // Email waits for its slot at 12:00 and sends all three in one message.
      await sync(at(0));
      const noon = new Date("2026-12-01T12:00:00Z");
      await sendDigests(db, noon, deps({ fake, email: email.driver }, noon));
      expect(email.calls).toHaveLength(1);
      expect(email.calls[0]!.text).toContain("Jobsmith: 3 new roles");
      expect(email.calls[0]!.email).toMatch(/@example\.com$/);
      // Nothing repeats.
      await s.notifyChannel.upsert("email", { nextDigestAt: new Date(noon.getTime() - 1000) });
      await sendDigests(db, new Date(noon.getTime() + 1000), deps({ fake, email: email.driver }, noon));
      expect(email.calls).toHaveLength(1);
      expect(fake.sent).toHaveLength(3);
    } finally {
      await close();
    }
  });

  it("as-found sends at the end of a pass that made a batch, at most 6 a local day; later batches wait in one message", async () => {
    const { db, s, source, close } = await world({ feed: { telegramMode: "as_found", digestHours: [9] } });
    try {
      const fake = createFakeChannel();
      for (let n = 0; n < 7; n++) {
        const now = at(n * 0.5);
        await batch(s, source.id, now, `Role ${n}`);
        await deliverAsFound(s, now, deps({ fake }, now));
      }
      expect(fake.sent).toHaveLength(6);
      const held = (await s.notifyChannel.get("fake"))!;
      expect(held.sentToday).toBe(6);
      // The held batch waits for the first digest slot of the next local day.
      expect(held.nextDigestAt?.toISOString()).toBe("2026-12-02T09:00:00.000Z");
      await batch(s, source.id, at(4), "Role 8");
      const next = new Date("2026-12-02T09:00:00Z");
      await sendDigests(db, next, deps({ fake }, next));
      expect(fake.sent).toHaveLength(7);
      expect(fake.sent[6]!.message.text).toContain("Jobsmith: 2 new roles");
      const after = (await s.notifyChannel.get("fake"))!;
      expect(after).toMatchObject({ sentDay: "2026-12-02", sentToday: 1, nextDigestAt: null });
    } finally {
      await close();
    }
  });

  it("a batch made during quiet hours is held and the morning digest carries it", async () => {
    const { db, s, source, close } = await world({ feed: { telegramMode: "as_found", quietHours: { start: 21, end: 8 }, digestHours: [9] } });
    try {
      const fake = createFakeChannel();
      const night = new Date("2026-12-01T22:00:00Z");
      await batch(s, source.id, night, "Night role");
      await deliverAsFound(s, night, deps({ fake }, night));
      expect(fake.sent).toHaveLength(0);
      const row = (await s.notifyChannel.get("fake"))!;
      expect(row.nextDigestAt?.toISOString()).toBe("2026-12-02T08:00:00.000Z");
      const morning = new Date("2026-12-02T08:00:00Z");
      await sendDigests(db, morning, deps({ fake }, morning));
      expect(fake.sent).toHaveLength(1);
      expect(fake.sent[0]!.message.text).toContain("Night role");
    } finally {
      await close();
    }
  });
});

describe("failures", () => {
  async function due() {
    const w = await world({ feed: { digestHours: [9] } });
    await batch(w.s, w.source.id, at(1), "Role");
    await w.s.notifyChannel.upsert("fake", { nextDigestAt: at(2) });
    return w;
  }

  it("a 429 leaves sent_through where it was and moves next_digest_at past retry_after", async () => {
    const { db, s, close } = await due();
    try {
      const limited = scripted("fake", () => ({ ok: false, code: "notify_rate_limited", message: "slow", retryAfterSeconds: 120 }));
      const now = at(3);
      expect(await sendDigests(db, now, deps({ fake: limited.driver }, now))).toEqual({ sent: 0, skipped: 0, failed: 1 });
      const row = (await s.notifyChannel.get("fake"))!;
      expect(row.sentThrough).toBeNull();
      expect(row.nextDigestAt!.getTime()).toBeGreaterThan(now.getTime() + 120_000);
      expect(row.lastErrorCode).toBe("notify_rate_limited");
    } finally {
      await close();
    }
  });

  it("a blocked answer sets telegram_link blocked, removes the channel row and stops sends", async () => {
    const { db, s, close } = await due();
    try {
      const blocked = scripted("fake", () => ({ ok: false, code: "notify_blocked", message: "forbidden" }));
      const now = at(3);
      await sendDigests(db, now, deps({ fake: blocked.driver }, now));
      expect((await s.telegramLink.get())!.status).toBe("blocked");
      expect(await s.notifyChannel.get("fake")).toBeNull();
      expect(await dueDigests(db, at(100))).toEqual([]);
    } finally {
      await close();
    }
  });

  it("a rejected email turns email digests off and removes the email row", async () => {
    const { db, s, close } = await world({ feed: { emailMode: "digest", telegramMode: "off", digestHours: [9] }, configured: ["email"] });
    try {
      await batch(s, (await seedFeedSource(s)).id, at(1), "Role");
      await s.notifyChannel.upsert("email", { nextDigestAt: at(2) });
      const rejected = scripted("email", () => ({ ok: false, code: "notify_blocked", message: "email_rejected" }));
      await sendDigests(db, at(3), deps({ email: rejected.driver }, at(3)));
      expect(parseFeedSettings((await s.profile.get())!.feed).alerts.emailMode).toBe("off");
      expect(await s.notifyChannel.get("email")).toBeNull();
    } finally {
      await close();
    }
  });

  it("an error is retried at the next pass; the fifth failed attempt records failed and moves next_digest_at to the next slot", async () => {
    const { db, s, close } = await due();
    try {
      const broken = scripted("fake", () => ({ ok: false, code: "notify_error", message: "boom" }));
      for (let attempt = 1; attempt <= 4; attempt++) {
        const now = at(2 + attempt);
        await sendDigests(db, now, deps({ fake: broken.driver }, now));
        const row = (await s.notifyChannel.get("fake"))!;
        expect(row.nextDigestAt!.getTime()).toBeLessThanOrEqual(at(2).getTime());
      }
      const now = at(8);
      await sendDigests(db, now, deps({ fake: broken.driver }, now));
      const row = (await s.notifyChannel.get("fake"))!;
      expect(row.nextDigestAt!.getTime()).toBeGreaterThan(now.getTime());
      expect(row.sentThrough).toBeNull();
      const rows = await s.notificationDelivery.listRecent("fake", 10);
      expect(rows.map((r) => [r.status, r.attempts, r.errorCode])).toEqual([
        ["failed", 5, "notify_error"],
        ["failed", 4, "notify_error"],
        ["failed", 3, "notify_error"],
        ["failed", 2, "notify_error"],
        ["failed", 1, "notify_error"],
      ]);
    } finally {
      await close();
    }
  });

  it("writes one notification_delivery row per attempt with status, attempts and error code, and a success stores the provider id", async () => {
    const { db, s, close } = await due();
    try {
      const flaky = scripted("fake", (n) => (n === 1 ? { ok: false, code: "notify_timeout", message: "t" } : { ok: true, data: { providerId: "msg-9" } }));
      await sendDigests(db, at(3), deps({ fake: flaky.driver }, at(3)));
      await sendDigests(db, at(4), deps({ fake: flaky.driver }, at(4)));
      const rows = await s.notificationDelivery.listRecent("fake", 10);
      expect(rows.map((r) => [r.status, r.attempts, r.errorCode, r.providerMessageId])).toEqual([
        ["sent", 2, null, "msg-9"],
        ["failed", 1, "notify_timeout", null],
      ]);
      expect(rows[0]!.sentAt?.toISOString()).toBe(at(4).toISOString());
    } finally {
      await close();
    }
  });
});

describe("isolation and retention", () => {
  it("digests for user A never contain user B's items", async () => {
    const a = await world({ feed: { digestHours: [9] } });
    try {
      const other = scoped(a.db, (await createTestUser(a.db, "send-other@example.com")).id);
      await batch(a.s, a.source.id, at(1), "Mine");
      const theirSource = await seedFeedSource(other);
      const theirs = await batch(other, theirSource.id, at(1), "Theirs");
      // A batch of A that smuggles B's item id.
      await seedNotification(a.s, { itemIds: [theirs.item.id], createdAt: at(1.5) });
      await a.s.notifyChannel.upsert("fake", { nextDigestAt: at(2) });
      const fake = createFakeChannel();
      await sendDigests(a.db, at(3), deps({ fake }, at(3)));
      expect(fake.sent[0]!.message.text).toContain("Mine");
      expect(fake.sent[0]!.message.text).not.toContain("Theirs");
    } finally {
      await a.close();
    }
  });

  it("dueDigests returns (userId, channel) pairs whose next_digest_at has passed, ids only", async () => {
    const { db, s, close } = await world();
    try {
      await s.notifyChannel.upsert("fake", { nextDigestAt: at(5) });
      expect(await dueDigests(db, at(4))).toEqual([]);
      expect(await dueDigests(db, at(5))).toEqual([{ userId: s.userId, channel: "fake" }]);
      await s.notifyChannel.upsert("fake", { nextDigestAt: null });
      expect(await dueDigests(db, at(50))).toEqual([]);
    } finally {
      await close();
    }
  });

  it("deliveries over 30 days old are deleted by retention", async () => {
    const { db, s, close } = await world();
    try {
      await s.notificationDelivery.insert({ channel: "fake", kind: "digest", status: "sent", notificationIds: [], createdAt: new Date("2026-10-01T00:00:00Z") } as never);
      await db.execute(`update notification_delivery set created_at = '2026-10-01T00:00:00Z'` as never);
      await s.notificationDelivery.insert({ channel: "fake", kind: "digest", status: "sent", notificationIds: [] });
      const report = await runRetention(s, new Date());
      expect(report.deletedDeliveries).toBe(1);
      expect(await s.notificationDelivery.listRecent("fake", 10)).toHaveLength(1);
    } finally {
      await close();
    }
  });
});
