import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedNotification } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";
import { syncNotifyChannels, recomputeNextDigest, telegramChannelName } from "@/lib/notify/channel-state";
import { parseFeedSettings, type FeedSettings } from "@/lib/feed/settings";
import type { NotifyChannelName } from "@/lib/notify/values";

const NOW = new Date("2026-11-21T10:00:00Z");
const settings = (alerts: Record<string, unknown> = {}): FeedSettings => parseFeedSettings({ alerts: { quietHours: null, ...alerts } });
const input = (over: Partial<Parameters<typeof syncNotifyChannels>[1]> = {}) => ({
  settings: settings(),
  telegramLinked: true,
  configured: ["telegram"] as NotifyChannelName[],
  timeZone: "UTC",
  now: NOW,
  ...over,
});

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `state-${Math.random().toString(36).slice(2)}@example.com`);
  return { close, s: scoped(db, user.id) };
}

describe("syncNotifyChannels", () => {
  it("telegram mode digest creates the row with next_digest_at", async () => {
    const { s, close } = await setup();
    try {
      await syncNotifyChannels(s, input());
      const row = (await s.notifyChannel.get("telegram"))!;
      expect(row.nextDigestAt?.toISOString()).toBe("2026-11-21T17:00:00.000Z");
    } finally {
      await close();
    }
  });

  it("mode off removes the row, and so does an unlinked chat", async () => {
    const { s, close } = await setup();
    try {
      await syncNotifyChannels(s, input());
      await syncNotifyChannels(s, input({ settings: settings({ telegramMode: "off" }) }));
      expect(await s.notifyChannel.get("telegram")).toBeNull();
      await syncNotifyChannels(s, input());
      expect(await s.notifyChannel.get("telegram")).not.toBeNull();
      await syncNotifyChannels(s, input({ telegramLinked: false }));
      expect(await s.notifyChannel.get("telegram")).toBeNull();
    } finally {
      await close();
    }
  });

  it("email digest on creates the email row only when email is configured", async () => {
    const { s, close } = await setup();
    try {
      await syncNotifyChannels(s, input({ settings: settings({ emailMode: "digest" }) }));
      expect(await s.notifyChannel.get("email")).toBeNull();
      await syncNotifyChannels(s, input({ settings: settings({ emailMode: "digest" }), configured: ["telegram", "email"] }));
      expect((await s.notifyChannel.get("email"))?.nextDigestAt).not.toBeNull();
      await syncNotifyChannels(s, input({ settings: settings({ emailMode: "off" }), configured: ["telegram", "email"] }));
      expect(await s.notifyChannel.get("email")).toBeNull();
    } finally {
      await close();
    }
  });

  it("as_found keeps next_digest_at null until a send is held", async () => {
    const { s, close } = await setup();
    try {
      await syncNotifyChannels(s, input({ settings: settings({ telegramMode: "as_found" }) }));
      expect((await s.notifyChannel.get("telegram"))!.nextDigestAt).toBeNull();
    } finally {
      await close();
    }
  });

  it("a settings change recomputes next_digest_at", async () => {
    const { s, close } = await setup();
    try {
      await syncNotifyChannels(s, input());
      await syncNotifyChannels(s, input({ settings: settings({ digestHours: [12] }) }));
      expect((await s.notifyChannel.get("telegram"))!.nextDigestAt?.toISOString()).toBe("2026-11-21T12:00:00.000Z");
      await recomputeNextDigest(s, "telegram", { settings: settings({ digestHours: [12] }), now: new Date("2026-11-21T12:00:00Z"), timeZone: "UTC" });
      expect((await s.notifyChannel.get("telegram"))!.nextDigestAt?.toISOString()).toBe("2026-11-22T12:00:00.000Z");
    } finally {
      await close();
    }
  });

  it("fake stands in for telegram when only fake is configured, and a new row starts at the newest batch", async () => {
    const { s, close } = await setup();
    try {
      expect(telegramChannelName(["fake"])).toBe("fake");
      expect(telegramChannelName(["telegram", "fake"])).toBe("telegram");
      expect(telegramChannelName([])).toBeNull();
      const old = await seedNotification(s, { createdAt: new Date("2026-11-20T10:00:00Z") });
      await syncNotifyChannels(s, input({ configured: ["fake"] }));
      const row = (await s.notifyChannel.get("fake"))!;
      expect(await s.notifyChannel.get("telegram")).toBeNull();
      expect(row.sentThrough?.toISOString()).toBe(old.createdAt.toISOString());
      // A second sync keeps sent_through.
      await seedNotification(s, { createdAt: new Date("2026-11-21T09:00:00Z") });
      await syncNotifyChannels(s, input({ configured: ["fake"] }));
      expect((await s.notifyChannel.get("fake"))!.sentThrough?.toISOString()).toBe(old.createdAt.toISOString());
    } finally {
      await close();
    }
  });
});
