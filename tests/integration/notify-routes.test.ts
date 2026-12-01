import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUser, makeTestDb } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { parseFeedSettings } from "@/lib/feed/settings";
import { createLinkCode, resetWrongCodeCounter } from "@/lib/notify/telegram/link";
import { signUnsubscribeToken } from "@/lib/notify/unsubscribe";
import { runTelegramWebhook, runUnsubscribe } from "@/lib/notify/webhook-run";
import { WEBHOOK_BODY_MAX } from "@/lib/notify/webhook";
import type { NotifyConfig } from "@/lib/notify/config";

const NOW = new Date("2026-12-01T10:00:00Z");
const SECRET = "w".repeat(32);
const AUTH = "a".repeat(32);
const HEADER = "x-telegram-bot-api-secret-token";

const webhookConfig: NotifyConfig = { channels: ["telegram"], telegram: { token: "t", updates: "webhook", webhookSecret: SECRET } };
const pollConfig: NotifyConfig = { channels: ["telegram"], telegram: { token: "t", updates: "poll", webhookSecret: null } };

beforeEach(() => resetWrongCodeCounter());

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `routes-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  const replies: { chatId: string; text: string }[] = [];
  const reply = async (chatId: string, text: string) => void replies.push({ chatId, text });
  const hook = (config: NotifyConfig, init: RequestInit) =>
    runTelegramWebhook(new Request("https://app.test/api/telegram/webhook", { method: "POST", ...init }), { config, db: () => db, reply, now: () => NOW });
  return { db, s, user, close, replies, hook };
}
const update = (text: string) => JSON.stringify({ update_id: 1, message: { chat: { id: 4242, type: "private" }, text } });

describe("telegram webhook handler", () => {
  it("401 without the header, and with a wrong header of the same length and of another length", async () => {
    const { hook, replies, close } = await setup();
    try {
      for (const headers of [{} as Record<string, string>, { [HEADER]: "x".repeat(32) }, { [HEADER]: "x".repeat(5) }, { [HEADER]: "x".repeat(64) }, { [HEADER]: "" }]) {
        const res = await hook(webhookConfig, { headers, body: update("/start") });
        expect(res.status).toBe(401);
      }
      expect(replies).toEqual([]);
    } finally {
      await close();
    }
  });

  it("404 when updates are polled or the secret is unset, even with a matching header", async () => {
    const { hook, close } = await setup();
    try {
      expect((await hook(pollConfig, { headers: { [HEADER]: SECRET }, body: "{}" })).status).toBe(404);
      const noSecret: NotifyConfig = { channels: ["telegram"], telegram: { token: "t", updates: "webhook", webhookSecret: null } };
      expect((await hook(noSecret, { headers: { [HEADER]: "" }, body: "{}" })).status).toBe(404);
      expect((await hook({ channels: [], telegram: null }, { headers: { [HEADER]: SECRET }, body: "{}" })).status).toBe(404);
    } finally {
      await close();
    }
  });

  it("200 and links the chat for a valid /start update with the right header, with no cookie and no redirect", async () => {
    const { hook, s, replies, close } = await setup();
    try {
      const code = await createLinkCode(s, NOW, () => new Uint8Array([10, 11, 12, 13, 14, 15, 16, 17]));
      const res = await hook(webhookConfig, { headers: { [HEADER]: SECRET }, body: update(`/start ${code.display}`) });
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      expect(await s.telegramLink.get()).toMatchObject({ status: "linked", chatId: "4242" });
      expect(replies).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("200 and no processing for a body over 64 KB, by header and by stream", async () => {
    const { hook, s, replies, close } = await setup();
    try {
      const code = await createLinkCode(s, NOW, () => new Uint8Array([10, 11, 12, 13, 14, 15, 16, 17]));
      const big = JSON.stringify({ message: { chat: { id: 4242 }, text: `/start ${code.display}` }, pad: "p".repeat(WEBHOOK_BODY_MAX) });
      expect((await hook(webhookConfig, { headers: { [HEADER]: SECRET }, body: big })).status).toBe(200);
      const chunk = new TextEncoder().encode(big.slice(0, 40_000));
      const stream = new ReadableStream({
        start(c) {
          c.enqueue(chunk);
          c.enqueue(chunk);
          c.close();
        },
      });
      const res = await hook(webhookConfig, { headers: { [HEADER]: SECRET }, body: stream, duplex: "half" } as RequestInit);
      expect(res.status).toBe(200);
      expect(replies).toEqual([]);
      expect((await s.telegramLink.get())?.status).not.toBe("linked");
    } finally {
      await close();
    }
  });

  it("200 for malformed JSON and for a handler failure after authentication", async () => {
    const { hook, close } = await setup();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await hook(webhookConfig, { headers: { [HEADER]: SECRET }, body: "{not json" })).status).toBe(200);
      expect((await hook(webhookConfig, { headers: { [HEADER]: SECRET }, body: "null" })).status).toBe(200);
      expect((await hook(webhookConfig, { headers: { [HEADER]: SECRET } })).status).toBe(200);
    } finally {
      spy.mockRestore();
      await close();
    }
  });
});

describe("unsubscribe handler", () => {
  const post = (db: Awaited<ReturnType<typeof setup>>["db"], t: string | null, secret = AUTH) =>
    runUnsubscribe(new Request(`https://app.test/api/notify/unsubscribe${t === null ? "" : `?t=${t}`}`, { method: "POST" }), { secret, db: () => db });

  it("a missing or bad token is 404 and a token signed with another secret is 404", async () => {
    const { db, user, close } = await setup();
    try {
      expect((await post(db, null)).status).toBe(404);
      expect((await post(db, "bad")).status).toBe(404);
      expect((await post(db, signUnsubscribeToken(user.id, "email", "z".repeat(32)))).status).toBe(404);
    } finally {
      await close();
    }
  });

  it("a good token turns email digests off, removes the email channel row and answers 200 with no redirect", async () => {
    const { db, s, user, close } = await setup();
    try {
      const settings = parseFeedSettings((await s.profile.get())?.feed);
      await s.profile.upsert({ feed: { ...settings, alerts: { ...settings.alerts, emailMode: "digest" } } });
      await s.notifyChannel.upsert("email", { nextDigestAt: NOW });
      const res = await post(db, signUnsubscribeToken(user.id, "email", AUTH));
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      expect(parseFeedSettings((await s.profile.get())?.feed).alerts.emailMode).toBe("off");
      expect(await s.notifyChannel.get("email")).toBeNull();
    } finally {
      await close();
    }
  });

  it("a token cannot turn anything else off, and takes the user id only from the verified token", async () => {
    const { db, s, user, close } = await setup();
    try {
      const other = scoped(db, (await createTestUser(db, `routes-o-${Math.random().toString(36).slice(2)}@example.com`)).id);
      const settings = parseFeedSettings((await s.profile.get())?.feed);
      await s.profile.upsert({ feed: { ...settings, alerts: { ...settings.alerts, emailMode: "digest", telegramMode: "digest" } } });
      await s.notifyChannel.upsert("telegram", { nextDigestAt: NOW });
      await other.profile.upsert({ feed: { ...settings, alerts: { ...settings.alerts, emailMode: "digest" } } });
      const t = signUnsubscribeToken(user.id, "email", AUTH);
      const res = await runUnsubscribe(
        new Request(`https://app.test/api/notify/unsubscribe?t=${t}&userId=${other.userId}&channel=telegram`, {
          method: "POST",
          body: JSON.stringify({ userId: other.userId, channel: "telegram" }),
        }),
        { secret: AUTH, db: () => db },
      );
      expect(res.status).toBe(200);
      expect(parseFeedSettings((await s.profile.get())?.feed).alerts).toMatchObject({ emailMode: "off", telegramMode: "digest" });
      expect(await s.notifyChannel.get("telegram")).not.toBeNull();
      expect(parseFeedSettings((await other.profile.get())?.feed).alerts.emailMode).toBe("digest");
    } finally {
      await close();
    }
  });
});
